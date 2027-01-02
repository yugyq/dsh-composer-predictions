import type { Context, Volatile } from "@deepseek-ai/cordis";
import z from "@deepseek-ai/schemastery";
import { legacyName } from "../shared/preferences.ts";

export const Config = z.object({
	enabled: z.boolean().default(true).volatile(),
	setupV1: z.boolean().default(false).volatile(),
	// 仅保存本地意向，绝不作为将来联网的许可。
	shareActive: z.boolean().default(false).volatile(),
	shareEffect: z.boolean().default(false).volatile(),
	shareTiming: z.boolean().default(false).volatile(),
	shareCompatibility: z.boolean().default(false).volatile(),
	shareUsage: z.boolean().default(false).volatile(),
	replyOnly: z.boolean().default(false).volatile(),
});
type Live<T> = Volatile<T> | T;
export interface Options {
	enabled?: Live<boolean>;
	setupV1?: Live<boolean>;
	replyOnly?: Live<boolean>;
}
function read<T>(v: Live<T>): T {
	return v && typeof v === "object" && "get" in v && typeof v.get === "function"
		? (v.get() as T)
		: (v as T);
}
export function setupDone(options: Options) {
	return read(options.setupV1) === true;
}
export function preferences(options: Options) {
	return {
		enabled: read(options.enabled) ?? true,
		replyOnly: read(options.replyOnly) ?? false,
	};
}
export type LegacyState = "clear" | "conflict" | "unknown";
type Entry = {
	options?: { name?: unknown } | null;
	disabled?: unknown;
};
// 只认完整枚举后的明确结论；旧版明确启用优先，其余不明确一律暂停。
export function legacyState(
	entries: Iterable<unknown> | undefined,
): LegacyState {
	if (!entries) return "unknown";
	let uncertain = false;
	try {
		const iterate = entries[Symbol.iterator];
		if (typeof iterate !== "function") return "unknown";
		const iterable = {
			[Symbol.iterator]: () => iterate.call(entries),
		};
		for (const raw of iterable) {
			try {
				if (!raw || typeof raw !== "object") {
					uncertain = true;
					continue;
				}
				const entry = raw as Entry;
				const options = entry.options;
				if (!options || typeof options !== "object") {
					uncertain = true;
					continue;
				}
				const name = options.name;
				if (typeof name !== "string" || name.trim() === "") {
					uncertain = true;
					continue;
				}
				if (name !== legacyName) continue;
				const disabled = entry.disabled;
				if (disabled === false) return "conflict";
				if (disabled !== true) uncertain = true;
			} catch {
				uncertain = true;
			}
		}
	} catch {
		return "unknown";
	}
	return uncertain ? "unknown" : "clear";
}
// 只使用 Loader 公布的模块名与开关，不解析旧插件配置。
export function checkLegacy(ctx: Context): LegacyState {
	try {
		const loader = (
			ctx as unknown as {
				get(name: string): { entries?: unknown } | undefined;
			}
		).get("loader");
		if (!loader || typeof loader.entries !== "function") return "unknown";
		return legacyState(loader.entries() as Iterable<unknown> | undefined);
	} catch {
		return "unknown";
	}
}

export function officialRoute(ctx: Context, provider: string) {
	const name =
		provider === "deepseek-account"
			? "@deepseek-ai/dsh-llm-deepseek-account"
			: provider === "deepseek-official"
				? "@deepseek-ai/dsh-llm-deepseek-api-key"
				: undefined;
	if (!name) return false;
	try {
		type Adapter = {
			disabled: boolean;
			options: { name: string; config?: { baseURL?: unknown } };
		};
		const host = ctx as unknown as {
			get(name: "loader"): { entries(): Iterable<Adapter> };
			get(
				name: "launchEnvironment",
			): { get(key: string): { value: string } | undefined } | undefined;
		};
		const entries = [...host.get("loader").entries()].filter(
			(e) => e.options.name === name && e.disabled === false,
		);
		if (entries.length !== 1) return false;
		const env = host.get("launchEnvironment");
		const url =
			entries[0]?.options.config?.baseURL ??
			(env
				? env.get("DEEPSEEK_BASE_URL")?.value
				: process.env.DEEPSEEK_BASE_URL);
		return (
			url === undefined ||
			url === "https://api.deepseek.com/anthropic" ||
			url === "https://api.deepseek.com/anthropic/"
		);
	} catch {
		return false;
	}
}
