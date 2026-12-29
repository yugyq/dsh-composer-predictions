import type { Context } from "@deepseek-ai/cordis";
import type { Agent } from "@deepseek-ai/dsh-agent";
import type {} from "@deepseek-ai/dsh-goal";
import type { Session } from "@deepseek-ai/dsh-session";

export type Anchor = {
	id: string;
	provider: string;
	model: string;
	time: number;
};
export function recent(anchor: Anchor | undefined, now = Date.now()) {
	return (
		!!anchor &&
		Number.isFinite(anchor.time) &&
		anchor.time > 0 &&
		now >= anchor.time &&
		now - anchor.time < 24 * 3600_000
	);
}
export type Basis = {
	anchor: Anchor | undefined;
	key: string;
	ids: Set<string>;
	completed: number | undefined;
};
// 末轮没有请求时仅向前寻找实际请求锚点。不要把标题、压缩事件或日志总长度用作预测身份。
export async function basis(s: Session): Promise<Basis | undefined> {
	const ids = new Set<string>();
	let completed: number | undefined;
	let anchor: Anchor | undefined,
		decided = false;
	let start = -1,
		automatic = false,
		human = false;
	const marks: (string | number)[] = [s.header.createdAt];
	let end = s.seq;
	scan: while (end > 0) {
		const from = Math.max(0, end - 64) as Session["seq"];
		const events = await s.readEvents(from, end);
		if (events.length !== end - from) return;
		for (let i = events.length - 1; i >= 0; i--) {
			const e = events[i];
			if (!e) return;
			if (!decided) {
				if (e.type === "assistant/message") {
					decided = true;
					const source = e.data.message.source;
					if (source?.kind === "model")
						anchor = {
							id: e.data.message.id,
							time: e.time,
							provider: source.provider,
							model: source.model,
						};
				} else if (
					e.type === "request/header" ||
					e.type === "assistant/attempt"
				)
					decided = true;
			}
			if (start >= 0) {
				if (decided) break scan;
				continue;
			}
			switch (e.type) {
				case "turn/end":
					if (e.data.reason.kind === "completed") completed = e.seq;
					break;
				case "turn/start":
					start = e.seq;
					if (decided || !ids.size) break scan;
					break;
				case "user/message":
					if (e.data.source.kind === "user") {
						human = true;
						ids.add(e.data.id);
					} else automatic = true;
					marks.push(e.seq, e.data.id);
					break;
				case "assistant/message":
					ids.add(e.data.message.id);
					marks.push(e.seq, e.data.message.id);
					break;
				case "tool/call":
					marks.push(e.seq, e.data.callId);
					break;
				case "tool/result":
					marks.push(e.seq, e.data.message.id);
					break;
			}
		}
		end = from;
	}
	if (!ids.size || (!human && automatic)) return;
	return { anchor, key: JSON.stringify([start, ...marks]), ids, completed };
}

export function idle(
	ctx: Context,
	a: Agent,
	paused: WeakMap<Agent, Set<unknown>>,
) {
	try {
		const s = a.session;
		if (
			ctx.sessions.get(s.id) !== s ||
			ctx.agents.get(s.id) !== a ||
			s.header.origin === "subagent" ||
			a.status !== "idle" ||
			a.inbox.nextStep.length ||
			a.inbox.nextTurn.length ||
			paused.get(a)?.size
		)
			return false;
		const goal = ctx.get("goals")?.get(a);
		return (
			ctx.agents.turnBoundaryOf(s).openTurnStartSeq === null &&
			!(goal?.phase === "active" && goal.activation === "armed")
		);
	} catch {
		return false;
	}
}
