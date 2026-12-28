import type { Route } from "../shared/preferences.ts";
export type Failure =
	"temporary" | "protocol" | "limit" | "capacity" | "config";
export type Outcome =
	| { kind: "ready"; text: string }
	| { kind: "empty" | "skip" }
	| { kind: Failure; delay?: number };
export type RecordState = { key: string } & (
	| { kind: "running" | "empty" | "rejected" }
	| {
			kind: "ready";
			id: string;
			text: string;
			shown: boolean;
			accepted: boolean;
			cycle: number;
	  }
	| { kind: "protocol" | "capacity"; route: string }
	| { kind: "temporary"; route: string; until: number }
);
export type Usage = { inputTokens: number; outputTokens: number };
export function routeKey(route: Route) {
	return JSON.stringify([route.provider, route.model]);
}
export function allowed(
	record: RecordState | undefined,
	route: Route,
	now: number,
) {
	if (!record || record.kind === "running") return true; // 遗留执行标记。当前进程的在途任务由 Room 互斥。
	if (record.kind === "protocol" || record.kind === "capacity")
		return record.route !== routeKey(route);
	if (record.kind === "temporary")
		return record.route !== routeKey(route) || now >= record.until;
	return false;
}
export function failureOf(error: unknown): Outcome {
	const e = error as {
		code?: string;
		failure?: { code?: string; providerRetryAfterMs?: number; status?: number };
	};
	const code = e?.failure?.code ?? e?.code;
	if (code === "CONTEXT_WINDOW_EXCEEDED") return { kind: "capacity" };
	if (
		code &&
		[
			"AUTH",
			"ACCOUNT_SIGN_IN_REQUIRED",
			"ACCOUNT_TOKEN_INVALID",
			"ACCOUNT_QUOTA",
			"INVALID_CREDENTIAL",
			"INVALID_CONFIG",
			"NO_CREDENTIAL_STORE",
			"MODEL_UNSUPPORTED",
			"UNKNOWN_MODEL",
			"CLIENT_UPGRADE_REQUIRED",
			"NO_ADAPTER",
			"MISSING_CREDENTIAL",
			"MODEL_NOT_FOUND",
			"QUOTA",
			"ACCOUNT_QUOTA_EXCEEDED",
		].includes(code)
	)
		return { kind: "config" };
	if (code === "RATE_LIMIT" || e?.failure?.status === 429) {
		const delay = e.failure?.providerRetryAfterMs;
		return {
			kind: "limit",
			delay: delay && Number.isFinite(delay) && delay > 0 ? delay : 60000,
		};
	}
	return { kind: "temporary" };
}

export function totals(cycle = 0) {
	return {
		cycle,
		tasks: 0,
		valid: 0,
		shown: 0,
		accepted: 0,
		failed: 0,
		protocol: 0,
		elapsed: 0,
		input: 0,
		output: 0,
		measured: 0,
	};
}
export type Totals = ReturnType<typeof totals>;
export class Demand {
	// 同一结果的采纳通知可能晚于另一窗口的拒绝。只在内存保留计数依据。
	private rejectedStats = new WeakMap<
		RecordState,
		{ id: string; cycle: number; shown: boolean; accepted: boolean }
	>();
	records = new Map<string, RecordState>();
	limits = new Map<string, number>();
	blocked = new Set<string>();
	stats = totals();
	canStart(session: string, key: string, route: Route, now = Date.now()) {
		const rec = this.records.get(session);
		return (
			!this.blocked.has(routeKey(route)) &&
			(this.limits.get(route.provider) ?? 0) <= now &&
			allowed(rec?.key === key ? rec : undefined, route, now)
		);
	}
	finish(
		session: string,
		key: string,
		id: string,
		route: Route,
		out: Outcome,
		cycle: number,
		elapsed: number,
		usage?: Usage,
		now = Date.now(),
	) {
		const stats = cycle === this.stats.cycle ? this.stats : undefined;
		if (stats && usage) {
			stats.measured++;
			stats.input += usage.inputTokens;
			stats.output += usage.outputTokens;
		}
		const target = routeKey(route);
		if (
			stats &&
			out.kind !== "ready" &&
			out.kind !== "empty" &&
			out.kind !== "skip"
		)
			stats.failed++;
		switch (out.kind) {
			case "ready":
				if (stats) {
					stats.valid++;
					stats.elapsed += elapsed;
				}
				this.records.set(session, {
					key,
					kind: "ready",
					id,
					text: out.text,
					shown: false,
					accepted: false,
					cycle,
				});
				break;
			case "empty":
				this.records.set(session, { key, kind: "empty" });
				break;
			case "protocol":
			case "capacity":
				if (stats && out.kind === "protocol") stats.protocol++;
				this.records.set(session, { key, kind: out.kind, route: target });
				break;
			case "temporary":
				this.records.set(session, {
					key,
					kind: "temporary",
					route: target,
					until: now + 60000,
				});
				break;
			case "limit":
				this.limits.set(
					route.provider,
					Math.max(
						this.limits.get(route.provider) ?? 0,
						now + (out.delay ?? 60000),
					),
				);
				this.records.delete(session);
				break;
			case "config":
				this.blocked.add(target);
				this.records.delete(session);
				break;
			case "skip":
				this.records.delete(session);
				break;
		}
	}
	action(session: string, id: string, kind: "shown" | "accepted" | "reject") {
		const current = this.records.get(session);
		if (!current) return false;
		const rec =
			current.kind === "ready" ? current : this.rejectedStats.get(current);
		if (!rec || rec.id !== id) return false;
		if (kind === "reject") {
			if (current.kind !== "ready") return false;
			const marker: RecordState = { key: current.key, kind: "rejected" };
			this.rejectedStats.set(marker, {
				id,
				cycle: rec.cycle,
				shown: rec.shown,
				accepted: rec.accepted,
			});
			this.records.set(session, marker);
			return true;
		}
		if (rec.cycle !== this.stats.cycle || rec[kind]) return false;
		if (!rec.shown) {
			this.stats.shown++;
			rec.shown = true;
		}
		if (kind === "accepted") {
			this.stats.accepted++;
			rec.accepted = true;
		}
		return true;
	}
	clear() {
		for (const [session, rec] of this.records)
			if (rec.kind === "ready" || rec.kind === "running")
				this.records.delete(session);
	}
}
