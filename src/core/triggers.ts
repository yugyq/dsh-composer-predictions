// 两组只区分启动时的资格，不从会话正文推断用户意图。
export type Trigger = "reply" | "other";
function bucket() {
	return {
		started: 0,
		calls: 0,
		measured: 0,
		priced: 0,
		cnyNano: 0,
		valid: 0,
		shown: 0,
		accepted: 0,
		typed: 0,
		left: 0,
		canceled: 0,
		timedOut: 0,
	};
}
export function emptyTriggers() {
	return { reply: bucket(), other: bucket() };
}
export function trackCall(row: ReturnType<typeof bucket>) {
	row.started++;
	let sent = false,
		typed = false,
		left = false,
		ended = false;
	return {
		send() {
			if (!sent && !ended) {
				sent = true;
				row.calls++;
			}
		},
		typing() {
			if (sent && !ended && !typed) {
				typed = true;
				row.typed++;
			}
		},
		leave() {
			if (sent && !ended && !left) {
				left = true;
				row.left++;
			}
		},
		end(reason: "done" | "canceled" | "timeout") {
			if (ended) return;
			ended = true;
			if (!sent) return;
			if (reason === "canceled") row.canceled++;
			if (reason === "timeout") row.timedOut++;
		},
	};
}
