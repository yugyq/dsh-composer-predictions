import type { Frame, Action } from "../shared/contract.ts";
import type { Round } from "./round.ts";
type Viewer = {
	eligible: boolean;
	post: (f: Frame) => void;
	close: () => void;
};
export class Room {
	viewers = new Set<Viewer>();
	round: Round | undefined;
	private enabled = true;
	onDemand?: () => void;
	onIdle?: () => void;
	onEmpty?: () => void;
	onAction?: (id: string, action: "shown" | "accepted" | "reject") => void;
	get eligible() {
		return this.enabled && [...this.viewers].some((v) => v.eligible);
	}
	snapshot(): Frame {
		return {
			id: this.round?.id ?? "",
			text: this.enabled ? (this.round?.text ?? null) : null,
		};
	}
	setEnabled(enabled: boolean) {
		if (this.enabled === enabled) return;
		this.enabled = enabled;
		if (!enabled) this.round?.pause();
		else if (this.round && !this.round.isCurrent()) {
			this.replace();
			return;
		}
		this.publish();
		this.update();
	}
	publish = () => {
		for (const v of this.viewers) v.post(this.snapshot());
	};
	update() {
		const eligible = this.eligible;
		if (!eligible) this.onIdle?.();
		this.round?.update(eligible);
	}
	replace(round?: Round) {
		this.round?.cancel();
		this.round = round;
		this.publish();
		this.update();
	}
	dispose() {
		this.replace();
		for (const v of this.viewers) v.close();
	}
}
// 仅保留最新快照。下行背压时无需累积过期正文。
export async function* subscribe(
	room: Room | undefined,
	up: AsyncIterable<Action>,
	signal: AbortSignal,
): AsyncIterable<Frame> {
	if (!room || signal.aborted) return;
	let pending: Frame | undefined,
		wake: (() => void) | undefined,
		closed = false;
	const v: Viewer = {
		eligible: false,
		post(f) {
			pending = f;
			wake?.();
		},
		close() {
			if (closed) return;
			closed = true;
			room.viewers.delete(v);
			room.update();
			if (!room.viewers.size) room.onEmpty?.();
			wake?.();
		},
	};
	signal.addEventListener("abort", v.close, { once: true });
	room.viewers.add(v);
	v.post(room.snapshot());
	async function consume() {
		for await (const msg of up) {
			if (closed) return;
			if ("eligible" in msg) {
				if (v.eligible === msg.eligible) continue;
				v.eligible = msg.eligible;
				room?.update();
				if (v.eligible) room?.onDemand?.();
			} else if ("reject" in msg) {
				if (room?.round?.text && room.round.id === msg.reject) {
					room.onAction?.(msg.reject, "reject");
					room.replace();
				}
			} else if ("shown" in msg) room?.onAction?.(msg.shown, "shown");
			else room?.onAction?.(msg.accepted, "accepted");
		}
	}
	void consume().then(v.close, v.close);
	try {
		while (!closed) {
			if (!pending)
				await new Promise<void>((resolve) => {
					wake = resolve;
				});
			if (!closed && pending) {
				const next = pending;
				pending = undefined;
				yield next;
			}
		}
	} finally {
		v.close();
		signal.removeEventListener("abort", v.close);
	}
}
