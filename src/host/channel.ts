import type { Context } from "@deepseek-ai/cordis";
import { TypertRemoteService, Remote } from "@deepseek-ai/dsh-typert-protocol";
import type { Request, Action, Command, Overview } from "../shared/contract.ts";
import { type Room, subscribe } from "../core/room.ts";

export class PredictionService extends TypertRemoteService {
	constructor(
		ctx: Context,
		private roomFor: (id: string) => Room | undefined,
		private inspect: () => import("../shared/contract.ts").Availability,
		private operate: (op: Command) => Promise<Overview>,
	) {
		super(ctx, "composerPredictions");
	}
	@Remote({
		mode: "stream",
		resources: {
			session: (r: Request) =>
				r.sessionId as import("@deepseek-ai/dsh-session").Session["id"],
		},
	})
	watch({ sessionId }: Request, signal: AbortSignal) {
		const invocation = this.ctx.invocation;
		if (!invocation) throw Error("No active invocation");
		const up = invocation.uplink<Action>();
		return subscribe(this.roomFor(sessionId), up, signal);
	}
	@Remote
	manage(operation: Command) {
		if (this.ctx.invocation?.peer.principal.kind !== "owner")
			throw Error("Owner access required");
		return this.operate(operation);
	}
	@Remote
	availability() {
		return this.inspect();
	}
}
