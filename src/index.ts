import type { Context } from "@deepseek-ai/cordis";
import type { Agent } from "@deepseek-ai/dsh-agent";
import type { Session } from "@deepseek-ai/dsh-session";
import { Round } from "./core/round.ts";
import { Room } from "./core/room.ts";
import { type Outcome, type Usage, totals, routeKey } from "./core/demand.ts";
import { PredictionService } from "./host/channel.ts";
import { basis, idle, type Basis } from "./host/context.ts";
import { LocalState } from "./host/storage.ts";
import { modelOf, predict } from "./host/request.ts";
import { checkLegacy, preferences, type Options } from "./host/preferences.ts";
export { Config } from "./host/preferences.ts";
export const inject = ["sessions", "agents", "llm", "typertGateway"];

// 可选服务。仅依赖 DSH 的批量变更通知及单会话存在性查询。
type Persistence = { stat(id: Session["id"]): Promise<unknown> };
declare module "@deepseek-ai/cordis" {
	interface Events {
		"session-persistence/flush"(ids: readonly Session["id"][]): void;
	}
}

// 一条订阅可以早于 Session 和 Agent 建立。只观察宿主加载，不主动唤醒会话。
class Watch extends Room {
	checking: number | undefined;
	revision = 0;
	pending: number | undefined;
	invalidate() {
		this.revision++;
		this.pending = undefined;
		if (this.round) this.replace();
	}
}

export function apply(ctx: Context, config: Options = {}) {
	const rooms = new Map<string, Watch>();
	const state = new LocalState(ctx);
	const paused = new WeakMap<Agent, Set<unknown>>();
	let active = true,
		disposed = false,
		warned = false;
	function refresh() {
		const conflict = checkLegacy(ctx);
		if (conflict === "conflict" && !warned)
			ctx.logger.warn("Predictions paused while Composer Quill is enabled");
		warned = conflict === "conflict";
		const enabled = preferences(config).enabled && !warned;
		if (active !== enabled) {
			active = enabled;
			for (const [id, r] of rooms) {
				r.invalidate();
				r.setEnabled(enabled);
				if (enabled) check(id, r);
			}
		}
		return conflict;
	}
	let queued = false;
	const sync = () => {
		if (queued) return;
		queued = true;
		queueMicrotask(() => {
			queued = false;
			if (!disposed) refresh();
		});
	};
	ctx.on("internal/plugin", sync, { global: true });
	ctx.on("internal/status", sync, { global: true });
	ctx.on("loader/volatile-update", () => {
		refresh();
	});
	// 与单纯切换预测模型区别开，只复核宿主报告恢复机会的失败路由。
	function recover(provider?: string) {
		if (!state.blocked.size) return;
		const affected = new Set<string>();
		for (const target of state.blocked) {
			if (provider === undefined || JSON.parse(target)[0] === provider) {
				state.blocked.delete(target);
				affected.add(target);
			}
		}
		for (const [id, r] of rooms) {
			if (!active || !r.eligible) continue;
			const a = ctx.agents.get(id as Session["id"]);
			if (!a || !idle(ctx, a, paused)) continue;
			try {
				const route = modelOf(a, preferences(config).route);
				if (route && affected.has(routeKey(route))) check(id, r);
			} catch {
				/* 原生模型尚未就绪 */
			}
		}
	}
	ctx.on("llm/models-updated", (provider) => recover(provider), {
		global: true,
	});
	ctx.on("llm/adapters-updated", () => recover(), { global: true });
	refresh();
	function detach(id: string, r: Watch) {
		if (
			r.viewers.size ||
			(r.round?.running && !r.round.text && !r.round.aborted)
		)
			return;
		if (rooms.get(id) === r) {
			r.invalidate();
			rooms.delete(id);
		}
	}
	function room(id: string) {
		const existing = rooms.get(id);
		if (existing) return existing;
		const r = new Watch();
		rooms.set(id, r);
		r.setEnabled(active);
		r.onDemand = () => check(id, r);
		r.onIdle = () => {
			r.pending = undefined;
			if (!r.round) r.revision++;
		};
		r.onEmpty = () => detach(id, r);
		r.onAction = (result, kind) => {
			if (active && state.action(id, result, kind)) void state.save();
		};
		return r;
	}
	new PredictionService(ctx, room, refresh, async (op) => {
		await state.loaded;
		if (op === "clear") {
			for (const r of rooms.values()) r.invalidate();
			state.clear();
			await state.save();
		}
		if (op === "reset") {
			state.stats = totals(state.stats.cycle + 1);
			await state.save();
		}
		return {
			...state.stats,
			degraded: state.degraded,
			blocked: state.blocked.size > 0,
		};
	});

	function check(id: string, r: Watch) {
		if (!active || disposed || !r.eligible || rooms.get(id) !== r) return;
		const rev = r.revision;
		const triggeredAt = Date.now();
		if (r.checking === rev) return;
		r.checking = rev;
		const current = () =>
			!disposed && active && rooms.get(id) === r && r.revision === rev;
		// 等待同一批事件及网关的草稿通知落定，不能在事件回调中阻塞宿主。
		void (async () => {
			await state.loaded;
			await new Promise<void>((resolve) => setImmediate(resolve));
			if (!current() || !r.eligible) return;
			const a = ctx.agents.get(id as Session["id"]);
			if (!a || !idle(ctx, a, paused)) {
				if (!a || a.status === "idle") r.pending = undefined;
				return;
			}
			if (r.round && !r.round.aborted) return;
			const info = await basis(a.session);
			if (
				!current() ||
				!r.eligible ||
				!idle(ctx, a, paused) ||
				(r.round && !r.round.aborted)
			)
				return;
			const immediate =
				r.pending !== undefined && r.pending === info?.completed;
			r.pending = undefined;
			if (!info) return;
			const rec = state.records.get(id);
			if (rec && rec.key !== info.key) {
				state.records.delete(id);
				void state.save();
			}
			const valid = () => current() && idle(ctx, a, paused);
			if (rec?.key === info.key && rec.kind === "ready") {
				const restored = new Round(
					rec.id,
					valid,
					async () => undefined,
					r.publish,
				);
				restored.restore(rec.text);
				r.replace(restored);
				return;
			}
			const route = modelOf(a, preferences(config).route);
			if (!route || !state.canStart(id, info.key, route, triggeredAt)) return;
			const task: Round = new Round(
				crypto.randomUUID(),
				valid,
				(signal, stillValid) => run(id, r, a, info, task, signal, stillValid),
				r.publish,
			);
			task.onInvalid = () => {
				if (r.round === task) r.replace();
			};
			if (!immediate) task.update(false);
			r.replace(task);
		})()
			.catch(() => {
				if (current()) ctx.logger.warn("Prediction eligibility check failed");
			})
			.finally(() => {
				if (r.checking === rev) r.checking = undefined;
			});
	}

	async function run(
		id: string,
		r: Watch,
		a: Agent,
		info: Basis,
		task: Round,
		signal: AbortSignal,
		valid: () => boolean,
	) {
		const start = performance.now();
		const route = modelOf(a, preferences(config).route);
		if (!route || !state.canStart(id, info.key, route) || !r.eligible) {
			if (r.round === task) r.replace();
			return;
		}
		const cycle = state.stats.cycle;
		let usage: Usage | undefined;
		let finished = false;
		const finish = (out: Outcome) => {
			if (finished || signal.aborted || r.round !== task || disposed) return;
			finished = true;
			state.finish(
				id,
				info.key,
				task.id,
				route,
				out,
				cycle,
				performance.now() - start,
				usage,
			);
			void state.save();
			if (out.kind !== "ready") {
				// 清掉执行句柄，保留原因。只有下一次需求事件才允许重新检查。
				r.replace();
				detach(id, r);
			}
		};
		task.onTimeout = () => finish({ kind: "temporary" });
		state.stats.tasks++;
		state.records.set(id, { key: info.key, kind: "running" });
		await state.save();
		const canSend = () =>
			valid() && r.eligible && state.canStart(id, info.key, route);
		const result = canSend()
			? await predict(ctx, a, signal, info.ids, canSend, route, (u) => {
					usage = u;
				})
			: undefined;
		if (signal.aborted || r.round !== task) return;
		if (!valid() && performance.now() - start >= 5000) {
			finish({ kind: "temporary" });
			return;
		}
		const out = result && valid() ? result : { kind: "skip" as const };
		finish(out);
		if (out.kind === "ready") {
			// 最后一个查看者已离开时保留缓存，释放运行时订阅。
			if (!r.viewers.size) setImmediate(() => detach(id, r));
			return out.text;
		}
		return;
	}

	function activity(a: Agent) {
		const r = rooms.get(a.session.id);
		if (!r || ctx.agents.get(a.session.id) !== a) return;
		if (a.status !== "idle" || paused.get(a)?.size) r.invalidate();
		else check(a.session.id, r);
	}
	ctx.on(
		"agent/created",
		({ agent }) => {
			activity(agent);
			return undefined;
		},
		{ global: true },
	);
	ctx.on("agent/status", ({ agent }) => activity(agent), { global: true });
	ctx.on(
		"agent/paused",
		({ agent, id }) => {
			const ids = paused.get(agent) ?? new Set();
			ids.add(id);
			paused.set(agent, ids);
			activity(agent);
		},
		{ global: true },
	);
	ctx.on(
		"agent/resumed",
		({ agent, id }) => {
			paused.get(agent)?.delete(id);
			activity(agent);
		},
		{ global: true },
	);
	ctx.on(
		"agent/disposed",
		({ agent }) => {
			const other = ctx.agents.get(agent.session.id);
			if (!other || other === agent) rooms.get(agent.session.id)?.invalidate();
		},
		{ global: true },
	);
	// disposed 也表示普通卸载，不能据此清除磁盘记录。
	ctx.on(
		"session-persistence/flush",
		async (ids) => {
			await state.loaded;
			const backend = () =>
				ctx.get("sessionPersistence") as Persistence | undefined;
			const store = backend();
			if (!store?.stat || disposed) return;
			let changed = false;
			for (const id of ids) {
				const record = state.records.get(id);
				if (!record || ctx.sessions.get(id)) continue;
				try {
					if ((await store.stat(id)) !== undefined) continue;
					if (disposed || backend() !== store) break;
					if (!ctx.sessions.get(id) && state.records.get(id) === record) {
						state.records.delete(id);
						changed = true;
					}
				} catch {
					/* 存储不可用时无法确认删除，保留原记录。 */
				}
			}
			if (changed && !disposed) await state.save();
		},
		{ global: true },
	);
	ctx.on(
		"session/disposed",
		(s) => {
			const other = ctx.sessions.get(s.id);
			if (!other || other === s) rooms.get(s.id)?.invalidate();
		},
		{ global: true },
	);
	ctx.on(
		"session/event",
		(s, e) => {
			if (
				!s.isOwnSeq(e.seq) ||
				s.header.origin === "subagent" ||
				ctx.sessions.get(s.id) !== s
			)
				return;
			const r = rooms.get(s.id);
			switch (e.type) {
				case "turn/start":
				case "user/message":
				case "assistant/message":
				case "tool/call":
				case "tool/result":
					r?.invalidate();
					state.forget(s.id);
					if (r && e.type !== "turn/start") check(s.id, r);
					return;
				case "agent/inbox/spliced":
				case "goal/change":
					if (!r) return;
					if (e.type === "agent/inbox/spliced" && e.data.inserted.length) {
						r.invalidate();
						return;
					}
					if (e.type === "goal/change" && r.round && !r.round.isCurrent())
						r.invalidate();
					check(s.id, r);
					return;
				case "turn/end": {
					if (!r || !active || !r.eligible) return;
					const a = ctx.agents.get(s.id);
					if (
						!a ||
						a.inbox.nextTurn.length ||
						a.inbox.nextStep.length ||
						paused.get(a)?.size
					)
						return;
					const rev = r.revision;
					const instant = e.data.reason.kind === "completed";
					if (instant) r.pending = e.seq;
					void a
						.whenIdle()
						.then(() => {
							if (!disposed && r.revision === rev && ctx.agents.get(s.id) === a)
								check(s.id, r);
						})
						.catch(() => {
							if (!disposed) ctx.logger.warn("Prediction handoff check failed");
						});
				}
			}
		},
		{ global: true },
	);
	ctx.effect(() => async () => {
		disposed = true;
		for (const r of rooms.values()) r.dispose();
		rooms.clear();
		await state.close();
	});
}
