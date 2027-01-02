import type { Context } from "@deepseek-ai/cordis";
import type { Agent } from "@deepseek-ai/dsh-agent";
import type { Session } from "@deepseek-ai/dsh-session";
import { measureArrival, type Outcome, totals } from "./core/demand.ts";
import { Room } from "./core/room.ts";
import { budgetMs, Round } from "./core/round.ts";
import { type Trigger, trackCall } from "./core/triggers.ts";
import { startUsage } from "./core/usage.ts";
import { PredictionService } from "./host/channel.ts";
import { type Basis, basis, idle, recent } from "./host/context.ts";
import {
	checkLegacy,
	type LegacyState,
	type Options,
	officialRoute,
	preferences,
	setupDone,
} from "./host/preferences.ts";
import { modelOf, predict } from "./host/request.ts";
import { LocalState } from "./host/storage.ts";
import type { Overview } from "./shared/contract.ts";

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
	let latest: Overview["latest"];
	const paused = new WeakMap<Agent, Set<unknown>>();
	let loaded = false;
	const needsSetup = () => !setupDone(config) && !state.previousUse;
	let active = false,
		disposed = false,
		lastLegacy: LegacyState | undefined;
	function refresh() {
		const legacy = checkLegacy(ctx);
		if (legacy !== "clear" && legacy !== lastLegacy)
			ctx.logger.warn(
				legacy === "conflict"
					? "Predictions paused while Composer Quill is enabled"
					: "Predictions paused because Composer Quill status is unknown",
			);
		lastLegacy = legacy;
		const enabled =
			loaded &&
			!needsSetup() &&
			preferences(config).enabled &&
			legacy === "clear";
		if (active !== enabled) {
			active = enabled;
			for (const [id, r] of rooms) {
				r.invalidate();
				r.setEnabled(enabled);
				if (enabled) check(id, r);
			}
		}
		return legacy;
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
	void state.loaded.then(() => {
		loaded = true;
		if (!disposed) refresh();
	});
	function detach(id: string, r: Watch) {
		if (
			r.viewers.size ||
			(r.round?.running && !r.round.text && !r.round.aborted)
		)
			return;
		if (rooms.get(id) === r) {
			rooms.delete(id);
			r.invalidate();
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
		r.onEmpty = () => {
			r.round?.onLeave?.();
			detach(id, r);
		};
		r.onAction = (result, kind) => {
			if (active && state.action(id, result, kind)) void state.save();
		};
		return r;
	}
	new PredictionService(ctx, room, refresh, async (op) => {
		await state.loaded;
		if (op !== "inspect" && needsSetup()) throw Error("Complete setup first");
		if (op === "clear") {
			for (const r of rooms.values()) r.invalidate();
			state.clear();
			await state.save();
		}
		if (op === "reset") {
			latest = undefined;
			state.stats = totals(state.stats.cycle + 1);
			await state.save();
		}
		return {
			...state.stats,
			setupRequired: needsSetup(),
			latest,
			degraded: state.degraded,
			blocked: [...state.records.values()].some((rec) => rec.kind === "config"),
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
			if (r.round && !r.round.aborted) {
				if (r.round.isCurrent()) return;
				r.invalidate();
				check(id, r);
				return;
			}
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
			// 配置错误绑定主请求，单独新增用户消息或中止一轮不解除阻断。
			if (
				rec?.kind === "config" &&
				(!info.anchor || rec.key === info.anchor.id)
			)
				return;
			if (rec && (rec.kind === "config" || rec.key !== info.key)) {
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
			// 先复用缓存。新回复必须属于刚完成的轮次，不能借用历史模型锚点。
			const freshReply =
				immediate && !!info.anchor && info.ids.has(info.anchor.id);
			const allowedNow = () => freshReply || !preferences(config).replyOnly;
			if (!allowedNow()) return;
			const route = recent(info.anchor) ? modelOf(a, info.anchor) : undefined;
			if (!route || !state.canStart(id, info.key, route, triggeredAt)) return;
			const task: Round = new Round(
				crypto.randomUUID(),
				valid,
				(signal, stillValid) =>
					run(
						id,
						r,
						a,
						info,
						task,
						signal,
						stillValid,
						allowedNow,
						freshReply ? "reply" : "other",
					),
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
		allowedNow: () => boolean,
		trigger: Trigger,
	) {
		const start = performance.now();
		const route = recent(info.anchor) ? modelOf(a, info.anchor) : undefined;
		if (
			!allowedNow() ||
			!route ||
			!state.canStart(id, info.key, route) ||
			!r.eligible
		) {
			if (r.round === task) r.replace();
			return;
		}
		const cycle = state.stats.cycle;
		const bucket = state.stats.triggers[trigger];
		const call = trackCall(bucket);
		task.onLeave = call.leave;
		const meter = startUsage(state.stats, route, bucket);
		const arrival = measureArrival(state.stats, () => {
			void state.save();
		});
		task.onTyping = (arrived) => {
			if (cycle === state.stats.cycle) {
				call.typing();
				arrival.typing(arrived);
			}
		};
		const report = (
			result: NonNullable<Overview["latest"]>["result"],
			elapsed: number,
		) => {
			if (cycle === state.stats.cycle)
				latest = {
					provider: route.provider,
					model: route.model,
					at: Date.now(),
					elapsed,
					result,
				};
		};
		let sent = 0,
			official = false;
		let finished = false;
		const settle = () => meter.settle(state.stats, sent, official);
		signal.addEventListener(
			"abort",
			() => {
				if (!finished) {
					call.end("canceled");
					report("canceled", performance.now() - start);
					settle();
					void state.save();
				}
			},
			{ once: true },
		);
		const finish = (out: Outcome, timeout = false) => {
			if (finished || signal.aborted || r.round !== task || disposed) return;
			finished = true;
			call.end(timeout ? "timeout" : "done");
			const output = settle();
			const elapsed = performance.now() - start;
			report(
				timeout ? "timeout" : out.kind === "protocol" ? out.issue : out.kind,
				elapsed,
			);
			if (out.kind === "ready" && cycle === state.stats.cycle)
				arrival.complete();
			state.finish(
				id,
				out.kind === "config" && info.anchor ? info.anchor.id : info.key,
				task.id,
				route,
				out,
				cycle,
				elapsed,
				output,
				Date.now(),
				trigger,
			);
			void state.save();
			if (out.kind !== "ready") {
				// 清掉执行句柄，保留原因。只有下一次需求事件才允许重新检查。
				r.replace();
				detach(id, r);
			}
		};
		task.onTimeout = () => finish({ kind: "temporary" }, true);

		state.records.set(id, { key: info.key, kind: "running" });
		await state.save();
		// 等待或准备请求期间可能切换策略。不干扰已经发出的请求。
		const canSend = () =>
			allowedNow() &&
			valid() &&
			recent(info.anchor) &&
			r.eligible &&
			state.canStart(id, info.key, route);
		const result = canSend()
			? await predict(
					ctx,
					a,
					signal,
					info.ids,
					canSend,
					route,
					meter.update,
					() => {
						sent = Date.now();
						official = officialRoute(ctx, route.provider);
						call.send();
					},
				)
			: undefined;
		if (signal.aborted || r.round !== task) return;
		if (!valid() && performance.now() - start >= budgetMs) {
			finish({ kind: "temporary" }, true);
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
			// send() 先写入队列，turn/start 会清除本轮记录。队列和直接提交按建议去重。
			if (e.type === "agent/inbox/spliced") {
				if (state.observeQueue(s.id, e.data, active)) void state.save();
			} else if (
				active &&
				e.type === "user/message" &&
				state.observeSubmission(s.id, [e.data])
			)
				void state.save();
			const r = rooms.get(s.id);
			switch (e.type) {
				case "turn/start":
				case "user/message":
				case "assistant/message":
				case "tool/call":
				case "tool/result":
					r?.invalidate();
					if (state.records.get(s.id)?.kind !== "config") state.forget(s.id);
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
