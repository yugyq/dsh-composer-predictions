import type { ProtocolIssue } from "./protocol.ts";
import { ledger } from "./usage.ts";

export type { Usage } from "./usage.ts";

import type { Route } from "../shared/preferences.ts";
export type Failure =
	"temporary" | "protocol" | "limit" | "capacity" | "config";
export type Outcome =
	| { kind: "ready"; text: string }
	| { kind: "empty" | "skip" }
	| { kind: "protocol"; issue: ProtocolIssue; reduced?: boolean }
	| { kind: Exclude<Failure, "protocol">; delay?: number };
export type RecordState = { key: string } & (
	| { kind: "running" | "empty" | "rejected" }
	| {
			kind: "ready";
			id: string;
			text: string;
			shown: boolean;
			accepted: boolean;
			compared?: boolean | undefined;
			cycle: number;
	  }
	| { kind: "protocol" | "capacity" | "config"; route: string }
	| { kind: "temporary"; route: string; until: number }
);

export function routeKey(route: Route) {
	return JSON.stringify([route.provider, route.model]);
}
export function allowed(
	record: RecordState | undefined,
	route: Route,
	now: number,
) {
	if (!record || record.kind === "running") return true; // 遗留执行标记。当前进程的在途任务由 Room 互斥。
	if (
		record.kind === "protocol" ||
		record.kind === "capacity" ||
		record.kind === "config"
	)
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
	if (code === "CONTEXT_WINDOW_EXCEEDED" || code === "UNSUPPORTED_CONTENT")
		return { kind: "capacity" };
	if (
		code &&
		[
			"AUTH",
			"ACCOUNT_SIGN_IN_REQUIRED",
			"ACCOUNT_TOKEN_INVALID",
			"ACCOUNT_QUOTA",
			"INVALID_CREDENTIAL",
			"INVALID_CONFIG",
			"UNSUPPORTED_OPTION",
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

export function emptyDiagnostics() {
	return {
		truncated: 0,
		reduced: 0,
		json: 0,
		body: 0,
		tool: 0,
		ending: 0,
		successOutput: 0,
		failureOutput: 0,
	};
}
export function emptyFeedback() {
	return { exact: 0, expanded: 0, different: 0, dismissed: 0 };
}
export function totals(cycle = 0) {
	return {
		cycle,
		...ledger(),
		valid: 0,
		shown: 0,
		accepted: 0,
		feedback: emptyFeedback(),
		failed: 0,
		protocol: 0,
		diagnostics: emptyDiagnostics(),
		elapsed: 0,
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

	stats = totals();
	canStart(session: string, key: string, route: Route, now = Date.now()) {
		const rec = this.records.get(session);
		return (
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
		output = 0,
		now = Date.now(),
	) {
		const stats = cycle === this.stats.cycle ? this.stats : undefined;
		const target = routeKey(route);
		if (
			stats &&
			out.kind !== "ready" &&
			out.kind !== "empty" &&
			out.kind !== "skip"
		) {
			stats.failed++;
			stats.diagnostics.failureOutput += output;
		} else if (stats && (out.kind === "ready" || out.kind === "empty"))
			stats.diagnostics.successOutput += output;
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
				if (stats && out.kind === "protocol") {
					stats.protocol++;
					if (out.issue) stats.diagnostics[out.issue]++;
					if (out.issue === "truncated" && out.reduced)
						stats.diagnostics.reduced++;
				}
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
				this.records.set(session, { key, kind: "config", route: target });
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
			if (rec.cycle === this.stats.cycle) this.stats.feedback.dismissed++;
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
	// 只比较宿主已接收的下一条人工消息。不保存正文，也不把未观察到提交算作放弃。
	observeSubmission(
		session: string,
		messages: readonly {
			source: { kind: string };
			content: readonly { type: string; text?: string }[];
		}[],
	) {
		const rec = this.records.get(session);
		if (
			rec?.kind !== "ready" ||
			!rec.accepted ||
			rec.compared ||
			rec.cycle !== this.stats.cycle
		)
			return false;
		const message = messages.find((m) => m.source.kind === "user");
		if (!message) return false;
		rec.compared = true;
		const text = message.content
			.map((b) => (b.type === "text" ? b.text : ""))
			.join("")
			.trim();
		const outcome =
			text === rec.text
				? "exact"
				: text.includes(rec.text)
					? "expanded"
					: "different";
		this.stats.feedback[outcome]++;
		return true;
	}
	clear() {
		for (const [session, rec] of this.records)
			if (rec.kind === "ready" || rec.kind === "running")
				this.records.delete(session);
	}
}
