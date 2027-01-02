import type { Route } from "../shared/preferences.ts";
export type Usage = {
	inputTokens: number;
	outputTokens: number;
	cacheReadTokens?: number;
	cacheWriteTokens?: number;
	totalTokens?: number;
};
type Quote = { currency: string; nano: number };
type Source = "native" | "plugin" | "api";
type Charge = Quote & { source: Source };
export function counters() {
	return {
		tasks: 0,
		measured: 0,
		priced: 0,
		input: 0,
		read: 0,
		write: 0,
		output: 0,
		complete: 0,
		knownInput: 0,
		knownRead: 0,
		charges: [] as Charge[],
	};
}
type Group = Route & ReturnType<typeof counters>;
export function ledger() {
	return { ...counters(), groups: [] as Group[] };
}
type Ledger = ReturnType<typeof ledger>;
function group(stats: Ledger, r: Route) {
	let g = stats.groups.find(
		(x) => x.provider === r.provider && x.model === r.model,
	);
	if (!g) {
		g = { provider: r.provider, model: r.model, ...counters() };
		stats.groups.push(g);
	}
	return g;
}
// 2026-12-29 核对，来源和节假日见 README。按北京时间发起时刻确定费率。
const holidays: Record<number, [number, number][]> = {
	2026: [
		[101, 103],
		[215, 223],
		[404, 406],
		[501, 505],
		[619, 621],
		[925, 927],
		[1001, 1007],
	],
	2027: [
		[101, 103],
		[205, 213],
		[403, 405],
		[501, 505],
		[609, 609],
		[915, 915],
		[1001, 1007],
	],
};
function multiplier(at: number) {
	const d = new Date(at + 8 * 3600000),
		h = d.getUTCHours();
	if (!Number.isFinite(d.getTime())) return;
	if ([0, 6].includes(d.getUTCDay()) || h < 9 || (h >= 12 && h < 14) || h >= 18)
		return 1;
	const md = (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
	const days = holidays[d.getUTCFullYear()];
	if (!days) return;
	return days.some(([a, b]) => md >= a && md <= b) ? 1 : 2;
}
const count = (n: unknown): n is number =>
	Number.isSafeInteger(n) && Number(n) >= 0;
export function validUsage(u: Usage) {
	return !!u && count(u.inputTokens) && count(u.outputTokens);
}
export function quote(
	r: Route,
	u: Usage,
	at: number,
	official: boolean,
	native?: Quote,
	plugin?: Quote,
): Charge | undefined {
	for (const [source, q] of [
		["native", native],
		["plugin", plugin],
	] as const)
		if (q && count(q.nano) && /^[A-Z]{3}$/.test(q.currency))
			return { currency: q.currency, nano: q.nano, source };
	if (
		!official ||
		!["deepseek-official", "deepseek-account"].includes(r.provider) ||
		u.cacheWriteTokens !== 0 ||
		!count(u.cacheReadTokens)
	)
		return;
	const factor = multiplier(at);
	if (!factor) return;
	const rates =
		r.model === "deepseek-v4-pro"
			? ([4500, 150, 13500] as const)
			: [
						"deepseek-flash",
						"deepseek-v4-flash",
						"deepseek-v4-flash-vision-exp",
					].includes(r.model)
				? ([1000, 20, 4000] as const)
				: undefined;
	if (!rates) return;
	const nano =
		factor *
		(rates[0] * u.inputTokens +
			rates[1] * u.cacheReadTokens +
			rates[2] * u.outputTokens);
	if (count(nano)) return { currency: "CNY", nano, source: "api" };
}
export function record(
	stats: Ledger,
	r: Route,
	u: Usage,
	at: number,
	official = false,
	native?: Quote,
	plugin?: Quote,
) {
	if (!validUsage(u)) return;
	const read = count(u.cacheReadTokens) ? u.cacheReadTokens : 0,
		write = count(u.cacheWriteTokens) ? u.cacheWriteTokens : 0;
	const total = read + write + u.inputTokens;
	const complete =
		(u.cacheReadTokens === undefined || count(u.cacheReadTokens)) &&
		(u.cacheWriteTokens === undefined || count(u.cacheWriteTokens)) &&
		(u.totalTokens === undefined
			? count(u.cacheReadTokens) && count(u.cacheWriteTokens)
			: u.totalTokens === total + u.outputTokens);
	const price = complete
		? quote(
				r,
				{ ...u, cacheReadTokens: read, cacheWriteTokens: write },
				at,
				official,
				native,
				plugin,
			)
		: undefined;
	for (const c of [stats, group(stats, r)]) {
		c.measured++;
		c.input += u.inputTokens;
		c.output += u.outputTokens;
		c.read += read;
		c.write += write;
		if (complete) {
			c.complete++;
			c.knownInput += total;
			c.knownRead += read;
		}
		if (price) {
			c.priced++;
			const old = c.charges.find(
				(x) => x.currency === price.currency && x.source === price.source,
			);
			if (old) old.nano += price.nano;
			else c.charges.push({ ...price });
		}
	}
	return price;
}
export function startUsage(
	stats: Ledger,
	r: Route,
	bucket?: { measured: number; priced: number; cnyNano: number },
) {
	stats.tasks++;
	group(stats, r).tasks++;
	let snapshot: Usage | undefined,
		settled = false;
	return {
		update(u: Usage) {
			if (!settled && validUsage(u)) snapshot = { ...u };
		},
		settle(current: Ledger, at: number, official: boolean) {
			if (settled) return;
			settled = true;
			if (current === stats && snapshot) {
				const price = record(stats, r, snapshot, at, official);
				if (bucket && at) {
					bucket.measured++;
					if (price?.currency === "CNY") {
						bucket.priced++;
						bucket.cnyNano += price.nano;
					}
				}
				return snapshot.outputTokens;
			}
		},
	};
}
