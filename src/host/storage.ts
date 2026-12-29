import type { Context } from "@deepseek-ai/cordis";
import { z } from "zod";
import { Demand } from "../core/demand.ts";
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
	z.strictObject({ key, kind: z.enum(["running", "empty", "rejected"]) }),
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
	}),
]);
const entry = z.tuple([key, record]);
const saved = z.strictObject({
	format: z.literal(2),
	records: z.array(z.unknown()),
	stats: statistics,
});
const previous = z.strictObject({
	records: z.array(entry),
	stats: z.strictObject({
		cycle: n,
		tasks: n,
		valid: n,
		shown: n,
		accepted: n,
		failed: n,
		protocol: n,
		elapsed: n,
		input: n,
		output: n,
		measured: n,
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
			name: "composer_predictions",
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
		const migrate = data != null && previous.safeParse(data).success;
		if (data != null && !migrate) {
			const result = saved.parse(data);
			for (const raw of result.records) {
				const parsed = entry.safeParse(raw);
				if (parsed.success) this.records.set(...parsed.data);
			}
			this.stats = result.stats;
		}
		this.writable = true;
		if (migrate) await this.save();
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
