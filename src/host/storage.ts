import type { Context } from "@deepseek-ai/cordis";
import { z } from "zod";
import {
	Demand,
	emptyDiagnostics,
	emptyFeedback,
	emptyTiming,
} from "../core/demand.ts";
import { parseSuggestion } from "../core/protocol.ts";
import { emptyTriggers } from "../core/triggers.ts";
import { statistics, triggers } from "../shared/contract.ts";

// 1.0.0 严格校验主快照和每条建议。扩展指标与去重位在独立的 DSH 存储单元中一起提交。
type Unit = {
	loadAll(): Promise<{ global: unknown }>;
	setGlobal(value: unknown): Promise<void>;
	close(): Promise<void>;
};
type Storage = {
	backend: {
		get(name: string): {
			kv?: {
				open(d: {
					name: string;
					version: number;
					tables: string[];
					hasGlobal: boolean;
				}): Promise<Unit>;
			};
		};
	};
};
const key = z.string().min(1),
	n = z.number().nonnegative();
const queued = z.strictObject({
	target: z.enum(["next-turn", "next-step"]),
	index: n.int(),
	outcome: z.enum(["exact", "expanded", "different"]),
});
const sources = z.strictObject({
	format: z.literal(1),
	cycle: n,
	triggers,
	origins: z.array(z.tuple([key, z.enum(["reply", "other"])])),
});
const metrics = z.strictObject({
	format: z.literal(1),
	cycle: n,
	feedback: statistics.shape.feedback.unwrap(),
	timing: statistics.shape.timing.unwrap(),
	comparisons: z.array(
		z.strictObject({
			id: key,
			accepted: z.boolean(),
			shown: z.boolean(),
			queued: queued.optional(),
		}),
	),
});
const record = z.union([
	z.strictObject({ key, kind: z.enum(["running", "empty"]) }),
	z.strictObject({ key, kind: z.literal("rejected") }),
	z.strictObject({
		key,
		kind: z.enum(["protocol", "capacity", "config"]),
		route: key,
	}),
	z.strictObject({ key, kind: z.literal("temporary"), route: key, until: n }),
	z.strictObject({
		key,
		kind: z.literal("ready"),
		id: key,
		text: z
			.string()
			.refine((t) => parseSuggestion(JSON.stringify({ suggestion: t })) === t),
		cycle: n,
		shown: z.boolean(),
		accepted: z.boolean(),
		compared: z.boolean().optional(),
		queued: queued.optional(),
	}),
]);
const entry = z.tuple([key, record]);
const saved = z.strictObject({
	format: z.literal(2),
	records: z.array(z.unknown()),
	// 兼容旧快照。主动拒绝与未采纳提交语义不同，不混计。
	stats: statistics.extend({
		feedback: z
			.union([
				statistics.shape.feedback.unwrap(),
				z
					.strictObject({ exact: n, expanded: n, different: n, dismissed: n })
					.transform(({ exact, expanded, different }) => ({
						exact,
						expanded,
						different,
						skipped: 0,
					})),
			])
			.optional(),
	}),
});
export class LocalState extends Demand {
	private unit: Unit | undefined;
	private sourceUnit: Unit | undefined;
	private sourcesWritable = false;
	private lastSources: string | undefined;
	private extra: Unit | undefined;
	private writable = false;
	private extraWritable = false;
	private lastMetrics: string | undefined;
	private loading = true;
	private writing = Promise.resolve();
	previousUse = false;
	degraded = false;
	readonly loaded: Promise<void>;
	constructor(ctx: Context) {
		super();
		this.loaded = this.load(ctx)
			.catch(() => {
				this.degraded = true;
			})
			.finally(() => {
				this.loading = false;
			});
	}
	private async load(ctx: Context) {
		const storage = (
			ctx as unknown as { get(name: string): Storage | undefined }
		).get("storage");
		const kv = storage?.backend.get("json").kv;
		const unit = await kv?.open({
			name: "composer_quill_next",
			version: 1,
			tables: [],
			hasGlobal: true,
		});
		if (!unit || !kv) {
			this.degraded = true;
			return;
		}
		this.unit = unit;
		const data = (await unit.loadAll()).global;
		// 只有空库或已识别的快照才允许写入，避免一次读错误覆盖原文件。
		if (data != null) {
			const result = saved.parse(data);
			for (const raw of result.records) {
				const parsed = entry.safeParse(raw);
				if (parsed.success) {
					const [id, rec] = parsed.data;
					// 旧拒绝记录继续抑制同一上下文的重复请求。
					this.records.set(
						id,
						rec.kind === "rejected" ? { key: rec.key, kind: "empty" } : rec,
					);
				}
			}
			this.stats = {
				...result.stats,
				triggers: emptyTriggers(),
				timing: result.stats.timing ?? emptyTiming(),
				feedback: result.stats.feedback ?? emptyFeedback(),
				diagnostics: result.stats.diagnostics ?? emptyDiagnostics(),
			};
		}
		// 旧安装没有引导标记。仅凭可识别的旧使用记录放行，不能把一次空存盘当成授权。
		this.previousUse =
			this.stats.tasks > 0 || this.records.size > 0 || this.stats.cycle > 0;
		this.writable = true;
		this.extra = await kv.open({
			name: "composer_quill_next_metrics",
			version: 1,
			tables: [],
			hasGlobal: true,
		});
		const raw = (await this.extra.loadAll()).global;
		if (raw != null) {
			const ext = metrics.parse(raw);
			this.lastMetrics = JSON.stringify(ext);
			// 旧版重置统计时会递增周期。清缓存、替换建议或旧版采纳后不能套用原来的比较结果。
			if (data != null && ext.cycle === this.stats.cycle) {
				this.stats.feedback = ext.feedback;
				this.stats.timing = ext.timing;
				const comparisons = new Map(ext.comparisons.map((c) => [c.id, c]));
				for (const rec of this.records.values()) {
					if (rec.kind !== "ready" || rec.cycle !== ext.cycle) continue;
					const c = comparisons.get(rec.id);
					if (!c || rec.accepted !== c.accepted || rec.shown !== c.shown)
						continue;
					rec.compared = true;
					if (c.queued) rec.queued = c.queued;
				}
			}
		}
		this.extraWritable = true;
		this.sourceUnit = await kv.open({
			name: "composer_quill_next_triggers",
			version: 1,
			tables: [],
			hasGlobal: true,
		});
		const stored = (await this.sourceUnit.loadAll()).global;
		if (stored != null) {
			const source = sources.parse(stored);
			if (data != null && source.cycle === this.stats.cycle) {
				this.stats.triggers = source.triggers;
				const origins = new Map(source.origins);
				for (const rec of this.records.values()) {
					if (rec.kind === "ready" && rec.cycle === source.cycle)
						rec.trigger = origins.get(rec.id);
				}
			}
		}
		this.sourcesWritable = true;
	}
	forget(id: string) {
		if (this.loading) {
			void this.loaded.then(() => this.forget(id));
			return;
		}
		if (this.records.delete(id)) void this.save();
	}
	save() {
		// 主快照优先。扩展统计未变化时跳过第二次写入，失败后下次重试。
		this.writing = this.writing
			.then(async () => {
				if (!this.unit || !this.writable) return;
				const { feedback, timing, triggers, ...stats } = this.stats;
				const origins: z.infer<typeof sources>["origins"] = [];
				const comparisons: z.infer<typeof metrics>["comparisons"] = [];
				const records = Array.from(this.records, ([session, rec]) => {
					if (rec.kind !== "ready") return [session, rec];
					const { compared, queued, trigger, ...base } = rec;
					if (trigger && rec.cycle === stats.cycle)
						origins.push([rec.id, trigger]);
					if (compared && rec.cycle === stats.cycle)
						comparisons.push({
							id: rec.id,
							accepted: rec.accepted,
							shown: rec.shown,
							queued,
						});
					return [session, base];
				});
				const extra = structuredClone({
					format: 1,
					cycle: stats.cycle,
					feedback,
					timing,
					comparisons,
				});
				const source = structuredClone({
					format: 1,
					cycle: stats.cycle,
					triggers,
					origins,
				});
				await this.unit.setGlobal(
					structuredClone({ format: 2, records, stats }),
				);
				if (!this.extraWritable || !this.extra) return;
				const encoded = JSON.stringify(extra);
				if (this.lastMetrics !== encoded) {
					await this.extra.setGlobal(extra);
					this.lastMetrics = encoded;
				}
				if (!this.sourcesWritable || !this.sourceUnit) return;
				const encodedSources = JSON.stringify(source);
				if (this.lastSources !== encodedSources) {
					await this.sourceUnit.setGlobal(source);
					this.lastSources = encodedSources;
				}
				this.degraded = false;
			})
			.catch(() => {
				this.degraded = true;
			});
		return this.writing;
	}
	async close() {
		await this.loaded;
		await this.writing;
		try {
			await Promise.all([
				this.unit?.close(),
				this.extra?.close(),
				this.sourceUnit?.close(),
			]);
		} catch {
			this.degraded = true;
		}
	}
}
