import type { Context, Volatile } from "@deepseek-ai/cordis";
import z from "@deepseek-ai/schemastery";
import { legacyName, type Route } from "../shared/preferences.ts";

export const Config = z.object({
	enabled: z.boolean().default(true).volatile(),
	route: z
		.union([
			"session",
			z.object({
				provider: z.string().required(),
				model: z.string().required(),
			}),
		])
		.default("session")
		.volatile(),
});
type Live<T> = Volatile<T> | T;
export interface Options {
	enabled?: Live<boolean>;
	route?: Live<Route | "session" | undefined>;
}
function read<T>(v: Live<T>): T {
	return v && typeof v === "object" && "get" in v && typeof v.get === "function"
		? (v.get() as T)
		: (v as T);
}
export function preferences(options: Options): {
	enabled: boolean;
	route?: Route;
} {
	const route = read(options.route);
	return {
		enabled: read(options.enabled) ?? true,
		...(route && route !== "session"
			? { route: { provider: route.provider, model: route.model } }
			: {}),
	};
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
