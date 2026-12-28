import type { Session } from "@deepseek-ai/dsh-session";
import type { Agent } from "@deepseek-ai/dsh-agent";
import type { Context } from "@deepseek-ai/cordis";
import type {} from "@deepseek-ai/dsh-goal";

export type Basis = {
	key: string;
	ids: Set<string>;
	completed: number | undefined;
};
// 每次只读当前会话的末轮。不要把标题、压缩事件或日志总长度用作预测身份。
export async function basis(s: Session): Promise<Basis | undefined> {
	const ids = new Set<string>();
	let completed: number | undefined;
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
			switch (e.type) {
				case "turn/end":
					if (e.data.reason.kind === "completed") completed = e.seq;
					break;
				case "turn/start":
					start = e.seq;
					break scan;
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
	return { key: JSON.stringify([start, ...marks]), ids, completed };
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
