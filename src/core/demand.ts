import type { ProtocolIssue } from "./protocol.ts";
import { emptyTriggers, type Trigger } from "./triggers.ts";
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
type Message = {
	source: { kind: string };
	content: readonly { type: string; text?: string }[];
};
type QueueChange = {
	target: "next-turn" | "next-step";
	start: number;
	removedCount?: number;
	outcome?: "canceled";
	inserted: readonly Message[];
};
type Comparison = "exact" | "expanded" | "different";
export type RecordState = { key: string } & (
	| { kind: "running" | "empty" }
	| {
			kind: "ready";
			id: string;
			text: string;
			trigger?: Trigger | undefined;
			shown: boolean;
			accepted: boolean;
			compared?: boolean | undefined;
			queued?:
				| { target: QueueChange["target"]; index: number; outcome: Comparison }
				| undefined;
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
	return { exact: 0, expanded: 0, different: 0, skipped: 0 };
}
export function emptyTiming() {
	return { under2: 0, under5: 0, slow: 0, early: 0, late: 0 };
}
// 只对能观察到首次输入且最终有建议的任务比较先后。两种通知可乱序。
export function measureArrival(stats: Totals, save: () => void) {
	let arrived: boolean | undefined;
	let ready = false;
	return {
		typing(value: boolean) {
			if (arrived !== undefined) return;
			arrived = value;
			if (ready) {
				stats.timing[value ? "early" : "late"]++;
				save();
			}
		},
		complete() {
			if (ready) return;
			ready = true;
			if (arrived !== undefined) stats.timing[arrived ? "early" : "late"]++;
		},
	};
}
export function totals(cycle = 0) {
	return {
		cycle,
		...ledger(),
		triggers: emptyTriggers(),
		valid: 0,
		shown: 0,
		accepted: 0,
		feedback: emptyFeedback(),
		failed: 0,
		protocol: 0,
		diagnostics: emptyDiagnostics(),
		timing: emptyTiming(),
		elapsed: 0,
	};
}
export type Totals = ReturnType<typeof totals>;
export class Demand {
	// 提交和采纳走不同通道。只暂存分类和去重信息，不能保留消息或建议正文。
	private pending = new Map<
		string,
		{
			id: string;
			cycle: number;
			trigger?: Trigger | undefined;
			shown: boolean;
			outcome: Comparison;
		}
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
		trigger?: Trigger,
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
					if (trigger) stats.triggers[trigger].valid++;
					stats.elapsed += elapsed;
					stats.timing[
						elapsed < 2000 ? "under2" : elapsed < 5000 ? "under5" : "slow"
					]++;
				}
				this.records.set(session, {
					key,
					kind: "ready",
					id,
					...(trigger ? { trigger } : {}),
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
	action(session: string, id: string, kind: "shown" | "accepted") {
		const live = this.records.get(session);
		const current = live?.kind === "ready" && live.id === id ? live : undefined;
		const pending = this.pending.get(session);
		const late =
			pending?.id === id && pending.cycle === this.stats.cycle
				? pending
				: undefined;
		const outcome = late?.outcome ?? current?.queued?.outcome;
		const rec = late ?? current;
		if (!rec || rec.cycle !== this.stats.cycle || current?.accepted)
			return false;
		if (!rec.shown) {
			this.stats.shown++;
			if (rec.trigger) this.stats.triggers[rec.trigger].shown++;
			rec.shown = true;
			if (current) current.shown = true;
			if (outcome) this.stats.feedback.skipped++;
		} else if (kind === "shown") return false;
		if (kind === "accepted") {
			this.stats.accepted++;
			if (rec.trigger) this.stats.triggers[rec.trigger].accepted++;
			if (current) current.accepted = true;
			if (outcome) {
				this.stats.feedback.skipped--;
				this.stats.feedback[outcome]++;
				this.pending.delete(session);
			}
		}
		return true;
	}
	// 宿主按位置报告队列变动。仅撤销被取消的那条比较，正常出队保留原统计。
	observeQueue(session: string, change: QueueChange, active: boolean) {
		const rec = this.records.get(session);
		if (rec?.kind !== "ready" || rec.cycle !== this.stats.cycle) return false;
		const q = rec.queued;
		const { target, start, removedCount = 0, inserted } = change;
		let changed = false;
		if (q && q.target === target && start <= q.index) {
			if (q.index >= start + removedCount) {
				q.index += inserted.length - removedCount;
				return inserted.length !== removedCount;
			}
			delete rec.queued;
			if (change.outcome !== "canceled") return true;
			this.pending.delete(session);
			const feedback = this.stats.feedback;
			if (rec.accepted || rec.shown) {
				const bucket = rec.accepted ? q.outcome : "skipped";
				feedback[bucket] = Math.max(0, feedback[bucket] - 1);
			}
			delete rec.compared;
			changed = true;
		}
		return (
			(active && this.observeSubmission(session, inserted, change)) || changed
		);
	}
	// 只比较宿主已接收的下一条人工消息。不保存正文，也不把未观察到提交算作放弃。
	observeSubmission(
		session: string,
		messages: readonly Message[],
		queue?: QueueChange,
	) {
		const rec = this.records.get(session);
		if (rec?.kind !== "ready" || rec.compared || rec.cycle !== this.stats.cycle)
			return false;
		const index = messages.findIndex((m) => m.source.kind === "user");
		const message = messages[index];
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
		if (queue)
			rec.queued = {
				target: queue.target,
				index: queue.start + index,
				outcome,
			};
		this.pending.delete(session);
		if (rec.accepted) this.stats.feedback[outcome]++;
		else {
			if (rec.shown) this.stats.feedback.skipped++;
			// 每个会话只保留最近一条，限制长期未采纳的历史占用。
			this.pending.set(session, {
				id: rec.id,
				cycle: rec.cycle,
				shown: rec.shown,
				trigger: rec.trigger,
				outcome,
			});
			if (this.pending.size > 64) {
				const oldest = this.pending.keys().next();
				if (!oldest.done) this.pending.delete(oldest.value);
			}
		}
		return true;
	}
	clear() {
		this.pending.clear();
		for (const [session, rec] of this.records)
			if (rec.kind === "ready" || rec.kind === "running")
				this.records.delete(session);
	}
}
