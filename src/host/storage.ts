import type { Context } from "@deepseek-ai/cordis";
import { z } from "zod";
import {
	Demand,
	emptyDiagnostics,
	emptyFeedback,
	emptyTiming,
} from "../core/demand.ts";
import { parseSuggestion } from "../core/protocol.ts";
import { statistics } from "../shared/contract.ts";

// 只使用 DSH 自己的 JSON 后端。单个版本化快照同时提交结果去重位与计数。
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
		queued: z
			.strictObject({
				target: z.enum(["next-turn", "next-step"]),
				index: n.int(),
				outcome: z.enum(["exact", "expanded", "different"]),
			})
			.optional(),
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
	private writable = false;
	private loading = true;
	private writing = Promise.resolve();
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
		const unit = await storage?.backend.get("json").kv?.open({
			name: "composer_quill_next",
			version: 1,
			tables: [],
			hasGlobal: true,
		});
		if (!unit) {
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
				timing: result.stats.timing ?? emptyTiming(),
				feedback: result.stats.feedback ?? emptyFeedback(),
				diagnostics: result.stats.diagnostics ?? emptyDiagnostics(),
			};
		}
		this.writable = true;
	}
	forget(id: string) {
		if (this.loading) {
			void this.loaded.then(() => this.forget(id));
			return;
		}
		if (this.records.delete(id)) void this.save();
	}
	save() {
		// 仅串行化同一个存储单元的落盘，不让会话互相等待模型调用。
		this.writing = this.writing
			.then(async () => {
				if (!this.unit || !this.writable) return;
				await this.unit.setGlobal(
					structuredClone({
						format: 2,
						records: [...this.records],
						stats: this.stats,
					}),
				);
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
			await this.unit?.close();
		} catch {
			this.degraded = true;
		}
	}
}
