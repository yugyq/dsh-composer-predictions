import type { Context, Volatile } from "@deepseek-ai/cordis";
import z from "@deepseek-ai/schemastery";
import { legacyName } from "../shared/preferences.ts";

export const Config = z.object({
	enabled: z.boolean().default(true).volatile(),
});
type Live<T> = Volatile<T> | T;
export interface Options {
	enabled?: Live<boolean>;
}
function read<T>(v: Live<T>): T {
	return v && typeof v === "object" && "get" in v && typeof v.get === "function"
		? (v.get() as T)
		: (v as T);
}
export function preferences(options: Options) {
	return { enabled: read(options.enabled) ?? true };
}
export async function cleanRoute(ctx: Context) {
	try {
		const entry = (
			ctx.fiber as unknown as {
				entry?: { options: { config?: Record<string, unknown> } };
			}
		)?.entry;
		const raw = entry?.options.config;
		if (!entry) return false;
		if (!raw || !Object.hasOwn(raw, "route")) return true;
		const editor = (
			ctx as unknown as {
				get(name: string):
					| {
							edit(
								e: unknown,
								change: (
									current: Record<string, unknown>,
								) => Record<string, unknown>,
							): Promise<unknown>;
					  }
					| undefined;
			}
		).get("configEditor");
		if (!editor) return false;
		await editor.edit(entry, (current) => {
			const next = { ...current };
			delete next.route;
			return next;
		});
		return !Object.hasOwn(entry.options.config ?? {}, "route");
	} catch {
		return false;
	}
}
type Entry = { options: { name: string }; disabled: boolean };
export function legacyState(entries: Iterable<Entry> | undefined) {
	if (!entries) return "unknown";
	for (const e of entries)
		if (e.options.name === legacyName && e.disabled === false)
			return "conflict";
	return "clear";
}
// 只使用 Loader 公布的模块名与开关，不解析旧插件配置。
export function checkLegacy(ctx: Context) {
	try {
		const loader = (
			ctx as unknown as {
				get(name: string): { entries(): Iterable<Entry> } | undefined;
			}
		).get("loader");
		return legacyState(loader?.entries());
	} catch {
		return "unknown" as const;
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
