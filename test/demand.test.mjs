// 只测试状态机、合成事件和存储边界。没有模型适配器或网络。

import assert from "node:assert/strict";
import { test } from "node:test";
import { LlmError } from "@deepseek-ai/dsh-llm";
import {
	Demand,
	failureOf,
	measureArrival,
	totals,
} from "../src/core/demand.ts";
import { trackCall } from "../src/core/triggers.ts";
import { startUsage } from "../src/core/usage.ts";
import { basis, idle } from "../src/host/context.ts";
import { latestSupported } from "../src/host/request.ts";
import { LocalState } from "../src/host/storage.ts";

const route = { provider: "one", model: "a" },
	other = { ...route, model: "b" },
	separate = { provider: "two", model: "a" };
function done(d, out, id = "r", cycle = 0) {
	d.finish("A", "K", id, route, out, cycle, 100, undefined, 1000);
}
function can(d, r = route, now = 1001) {
	return d.canStart("A", "K", r, now);
}
const suggestion = { kind: "ready", text: "相同内容" };
test("T15 展示、采纳跨客户端去重，同文新建议独立计数，跨统计周期不回填", () => {
	const d = new Demand();
	done(d, suggestion);
	for (const type of ["shown", "shown", "accepted", "accepted"])
		d.action("A", "r", type);
	assert.deepEqual([d.stats.shown, d.stats.accepted], [1, 1]);
	d.clear();
	done(d, suggestion, "r2");
	d.action("A", "r2", "shown");
	d.action("A", "r", "accepted");
	assert.equal(d.stats.accepted / d.stats.shown, 0.5);
	assert.equal(d.stats.elapsed, 200);
	d.stats = totals(1);
	d.action("A", "r2", "accepted");
	done(d, suggestion, "r3", 0);
	d.action("A", "r3", "shown");
	assert.deepEqual(d.stats, totals(1));
});
test("T17 正常空建议不因清缓存或切换模型重试", () => {
	const d = new Demand();
	done(d, { kind: "empty" });
	d.clear();
	assert.equal(can(d, other), false);
	assert.equal(d.canStart("A", "changed", other), true);
});
test("T08/T10 协议失败仅限制原模型，不计作 null 或时间冷却", () => {
	const d = new Demand();
	done(d, { kind: "protocol", issue: "json" });
	d.clear();
	assert.equal(can(d, route, 1e9), false);
	assert.ok(can(d, other));
	assert.equal(d.limits.size, 0);
	assert.equal(d.stats.failed, 1);
	assert.equal(d.stats.protocol, 1);
});
test("T08/T19 原生账户和凭据错误独立处理，明确配额故障优先于 HTTP 429", () => {
	for (const code of [
		"ACCOUNT_SIGN_IN_REQUIRED",
		"ACCOUNT_TOKEN_INVALID",
		"INVALID_CREDENTIAL",
		"UNKNOWN_MODEL",
		"MODEL_UNSUPPORTED",
		"INVALID_CONFIG",
		"ACCOUNT_QUOTA",
	]) {
		const error = new LlmError(
			"fixture",
			code,
			code === "ACCOUNT_QUOTA" ? { status: 429 } : {},
		);
		assert.deepEqual(failureOf(error), { kind: "config" });
	}
	assert.deepEqual(
		failureOf(
			new LlmError("fixture", "RATE_LIMIT", { providerRetryAfterMs: 1234 }),
		),
		{ kind: "limit", delay: 1234 },
	);
	assert.deepEqual(failureOf(new LlmError("fixture", "TRANSPORT")), {
		kind: "temporary",
	});
});
test("T19 冷却按独立供应商配置取最晚截止，配置异常仅阻止原模型", () => {
	const d = new Demand();
	done(
		d,
		failureOf({ failure: { code: "RATE_LIMIT", providerRetryAfterMs: 90000 } }),
	);
	done(d, failureOf({ failure: { status: 429 } }));
	assert.equal(d.limits.get("one"), 91000);
	assert.equal(d.canStart("B", "new", other, 90999), false);
	assert.ok(can(d, separate));
	assert.ok(can(d, other, 91000));
	done(d, failureOf({ code: "AUTH" }));
	assert.equal(can(d, route, 100000), false);
	assert.ok(can(d, other, 100000));

	assert.equal(can(d, route, 100000), false);
	assert.ok(d.canStart("A", "new", route, 100000));
	assert.equal(failureOf({ code: "CONTEXT_WINDOW_EXCEEDED" }).kind, "capacity");
});
function storage() {
	const disk = new Map();
	let broken = false;
	const kv = {
		open: async (descriptor) => {
			const { name } = descriptor;
			return {
				loadAll: async () => ({ global: structuredClone(disk.get(name)) }),
				setGlobal: async (data) => {
					if (broken) throw Error("storage");
					disk.set(name, structuredClone(data));
				},
				close: async () => {},
			};
		},
	};
	return {
		open: async () => {
			const d = new LocalState({
				get: () => ({ backend: { get: () => ({ kv }) } }),
			});
			await d.loaded;
			return d;
		},
		fail: (v) => {
			broken = v;
		},
	};
}
test("T04/T19 普通失败截止跨重启，限流和配置异常只在内存，恢复不重置时钟", async () => {
	const disk = storage(),
		a = await disk.open();
	done(a, { kind: "temporary" });
	a.clear();
	a.limits.set("one", 1e9);

	await a.save();
	await a.close();
	const b = await disk.open();
	assert.equal(can(b, route, 21000), false);
	assert.equal(can(b, route, 60999), false);
	assert.ok(can(b, route, 61000));
	assert.ok(can(b, other));
	assert.equal(b.limits.size, 0);
});
test("T04/T17 关闭期间保留缓存，重启保留展示位，清除失败可重试，中断任务可按需重建", async () => {
	const disk = storage(),
		a = await disk.open();
	done(a, suggestion);
	a.action("A", "r", "shown");
	await a.save();
	await a.close();
	const b = await disk.open();
	assert.equal(b.records.get("A").text, suggestion.text);
	assert.equal(b.action("A", "r", "shown"), false);
	b.action("A", "r", "accepted");
	assert.equal(b.stats.accepted, 1);
	disk.fail(true);
	b.clear();
	await b.save();
	assert.ok(b.degraded);
	assert.ok(can(b));
	disk.fail(false);
	await b.save();
	assert.ok(!b.degraded);
	const c = await disk.open();
	assert.equal(c.records.size, 0);
	c.records.set("A", { key: "K", kind: "running" });
	await c.save();
	const restored = await disk.open();
	assert.ok(can(restored));
});
function session() {
	const rows = [];
	const append = (type, data = {}) =>
		rows.push({ seq: rows.length, type, data });
	const s = {
		id: "a",
		header: { createdAt: 9 },
		get seq() {
			return rows.length;
		},
		readEvents: async (i, j) => rows.slice(i, j),
	};
	return { s, rows, append };
}
test("T03/T06 历史末轮跨页，标题和压缩不改变身份，工具、重生成与回退改变身份", async () => {
	const { s, rows, append } = session();
	assert.equal(await basis(s), undefined);
	append("turn/start");
	append("user/message", { id: "u", source: { kind: "user" } });
	append("assistant/message", {
		interrupted: true,
		message: { id: "partial" },
	});
	append("turn/end", { reason: { kind: "aborted" } });
	const first = await basis(s);
	assert.deepEqual([...first.ids].sort(), ["partial", "u"]);
	for (let i = 0; i < 130; i++) append("session/title");
	for (const e of [
		"compaction/summary",
		"model/selection",
		"environment/change",
		"system/message",
	])
		append(e);
	assert.equal((await basis(s)).key, first.key);
	append("tool/call", { callId: "c" });
	const mid = await basis(s);
	assert.notEqual(mid.key, first.key);
	append("tool/result", { message: { id: "t" } });
	assert.notEqual((await basis(s)).key, mid.key);
	const cut = rows.length;
	append("turn/start");
	append("assistant/message", { message: { id: "regen" } });
	const regen = await basis(s);
	assert.deepEqual([...regen.ids], ["regen"]);
	rows.length = cut;
	assert.notEqual((await basis(s)).key, regen.key);
	append("turn/start");
	append("user/message", { source: { kind: "runtime-context" }, id: "auto" });
	assert.equal(await basis(s), undefined);
});
test("T06 适配后不让上一轮正文或工具结果代替最新有效交互", () => {
	const messages = [
		{ id: "old", role: "user", content: [{ type: "text", text: "旧消息" }] },
		{ id: "u", role: "user", content: [{ type: "image" }] },
	];
	const ids = new Set(["u", "a"]);
	assert.equal(latestSupported(messages, ids, ["text"]), false);
	assert.equal(latestSupported(messages, ids, ["image"]), true);
	messages.push({
		id: "a",
		role: "assistant",
		content: [{ type: "text", text: "partial" }],
	});
	assert.ok(latestSupported(messages, ids, ["text"]));
});
test("T01 空闲证明不完整时不预测", () => {
	const { s } = session();
	const a = {
		session: s,
		status: "idle",
		inbox: { nextTurn: [], nextStep: [] },
	};
	const ctx = {
		sessions: { get: () => s },
		agents: {
			get: () => a,
			turnBoundaryOf: () => ({ openTurnStartSeq: null }),
		},
		get: () => undefined,
	};
	const paused = new WeakMap();
	assert.ok(idle(ctx, a, paused));
	ctx.agents.turnBoundaryOf = () => {
		throw Error("loading");
	};
	assert.equal(idle(ctx, a, paused), false);
});
function legacyTotals() {
	const { triggers, ...base } = totals();
	assert.ok(triggers);
	return base;
}
function fixtureState(
	unit,
	extra = {
		loadAll: async () => ({}),
		setGlobal: async () => {},
		close: async () => {},
	},
) {
	return new LocalState({
		get: () => ({
			backend: {
				get: () => ({
					kv: {
						open: async ({ name }) =>
							name === "composer_quill_next"
								? unit
								: name === "composer_quill_next_metrics"
									? extra
									: {
											loadAll: async () => ({}),
											setGlobal: async () => {},
											close: async () => {},
										},
					},
				}),
			},
		}),
	});
}
test("降级可读取主统计与已对比建议，再升级只恢复同一周期的扩展数据", async () => {
	function unit() {
		return {
			global: undefined,
			async loadAll() {
				return { global: structuredClone(this.global) };
			},
			async setGlobal(value) {
				this.global = value;
			},
			async close() {},
		};
	}
	const core = unit(),
		extra = unit();
	const state = fixtureState(core, extra);
	await state.loaded;
	done(state, suggestion);
	state.action("A", "r", "accepted");
	state.observeQueue(
		"A",
		{
			target: "next-turn",
			start: 0,
			inserted: [
				{
					source: { kind: "user" },
					content: [{ type: "text", text: suggestion.text }],
				},
			],
		},
		true,
	);
	await state.save();
	await state.close();
	assert.equal("feedback" in core.global.stats, false);
	assert.equal("timing" in core.global.stats, false);
	assert.equal("triggers" in core.global.stats, false);
	assert.deepEqual(core.global.records[0][1], {
		kind: "ready",
		key: "K",
		id: "r",
		text: suggestion.text,
		cycle: 0,
		shown: true,
		accepted: true,
	});
	assert.equal(JSON.stringify(extra.global).includes(suggestion.text), false);
	core.global.stats.tasks = 8;
	const reopened = fixtureState(core, extra);
	await reopened.loaded;
	assert.equal(reopened.stats.tasks, 8);
	assert.equal(reopened.stats.feedback.exact, 1);
	assert.equal(reopened.records.get("A").queued.index, 0);
	await reopened.close();
	core.global.stats.cycle++;
	core.global.records = [];
	const reset = fixtureState(core, extra);
	await reset.loaded;
	assert.equal(reset.records.size, 0);
	assert.equal(reset.stats.feedback.exact, 0);
	assert.equal(reset.stats.timing.under2, 0);
	await reset.close();
});
test("扩展数据无法识别时保留原件，主缓存仍能写入", async () => {
	let main,
		extraWrites = 0;
	const state = fixtureState(
		{
			loadAll: async () => ({}),
			setGlobal: async (value) => {
				main = value;
			},
			close: async () => {},
		},
		{
			loadAll: async () => ({ global: { format: 99 } }),
			setGlobal: async () => extraWrites++,
			close: async () => {},
		},
	);
	await state.loaded;
	done(state, suggestion);
	await state.save();
	assert.equal(state.degraded, true);
	assert.equal(main.records[0][1].text, suggestion.text);
	assert.equal(extraWrites, 0);
	await state.close();
});
test("T04/T15 旧拒绝记录转换为空建议，不丢失其他会话或历史统计", async () => {
	const stats = {
		...legacyTotals(),
		tasks: 7,
		feedback: { exact: 2, expanded: 1, different: 0, dismissed: 4 },
	};
	const records = [
		["one", { key: "K", kind: "rejected" }],
		["bad", { kind: "ready", text: 42 }],
		["two", { key: "L", kind: "empty" }],
	];
	let saved;
	const state = fixtureState({
		loadAll: async () => ({ global: { format: 2, records, stats } }),
		setGlobal: async (x) => {
			saved = x;
		},
		close: async () => {},
	});
	await state.loaded;
	assert.equal(state.stats.tasks, 7);
	assert.deepEqual([...state.records.keys()], ["one", "two"]);
	await state.save();
	await state.close();
	assert.deepEqual(saved.records, [
		["one", { key: "K", kind: "empty" }],
		records[2],
	]);
	assert.equal(saved.stats.feedback, undefined);
	assert.deepEqual(state.stats.feedback, {
		exact: 2,
		expanded: 1,
		different: 0,
		skipped: 0,
	});
});
test("T04 读取失败或未知格式时仅内存运行，不覆盖原存储，仍释放句柄", async () => {
	for (const loadAll of [
		async () => {
			throw Error("read");
		},
		async () => ({ global: { version: 2, stats: totals(), records: [] } }),
	]) {
		let writes = 0,
			closed = 0;
		const state = fixtureState({
			loadAll,
			setGlobal: async () => writes++,
			close: async () => closed++,
		});
		await state.loaded;
		done(state, suggestion);
		await state.save();
		assert.equal(can(state), false);
		state.clear();
		await state.save();
		await state.close();
		assert.deepEqual([state.degraded, writes, closed], [true, 0, 1]);
	}
});
test("T03/T04 加载期间会话内容变化，过期缓存不能随读取结果复活", async () => {
	const gate = Promise.withResolvers();
	let saved;
	const state = fixtureState({
		loadAll: () => gate.promise,
		setGlobal: async (v) => {
			saved = v;
		},
		close: async () => {},
	});
	state.forget("A");
	gate.resolve({
		global: {
			format: 2,
			stats: legacyTotals(),
			records: [
				["A", { key: "old", kind: "empty" }],
				["B", { key: "b", kind: "rejected" }],
			],
		},
	});
	await state.loaded;
	await state.close();
	assert.deepEqual([...state.records.keys()], ["B"]);
	assert.deepEqual(saved.records, [...state.records]);
});
test("先入队再采纳，跨轮去重且不恢复正文", () => {
	const d = new Demand();
	done(d, suggestion);
	d.action("A", "r", "shown");
	const input = [
		{
			source: { kind: "user" },
			content: [{ type: "text", text: "相同内容，再补充" }],
		},
	];
	assert.ok(d.observeSubmission("A", input));
	assert.equal(d.stats.feedback.skipped, 1);
	assert.equal(d.observeSubmission("A", input), false);
	d.records.delete("A");
	done(d, suggestion, "new");
	assert.equal(d.action("B", "r", "accepted"), false);
	assert.ok(d.action("A", "r", "accepted"));
	assert.equal(d.action("A", "r", "accepted"), false);
	assert.equal(d.records.get("A").accepted, false);
	assert.deepEqual(
		[
			d.stats.shown,
			d.stats.accepted,
			d.stats.feedback.skipped,
			d.stats.feedback.expanded,
		],
		[1, 1, 0, 1],
	);
});
test("迟到的展示和采纳可在入队后对账，清缓存阻断后续通知", () => {
	const d = new Demand();
	const input = [
		{
			source: { kind: "user" },
			content: [{ type: "text", text: suggestion.text }],
		},
	];
	for (const id of ["a", "b"]) {
		done(d, suggestion, id);
		d.observeSubmission("A", input);
		d.records.delete("A");
		d.action("A", id, "shown");
		if (id === "b") d.clear();
		d.action("A", id, "accepted");
	}
	assert.deepEqual(
		[
			d.stats.shown,
			d.stats.accepted,
			d.stats.feedback.skipped,
			d.stats.feedback.exact,
		],
		[2, 1, 1, 1],
	);
});
test("排队后迟到的展示和跨轮采纳不重复计数", () => {
	const d = new Demand();
	done(d, suggestion);
	d.observeQueue(
		"A",
		{
			target: "next-turn",
			start: 0,
			inserted: [{ source: { kind: "user" }, content: [] }],
		},
		true,
	);
	d.action("A", "r", "shown");
	d.records.delete("A");
	d.action("A", "r", "accepted");
	assert.deepEqual(
		[
			d.stats.shown,
			d.stats.accepted,
			d.stats.feedback.skipped,
			d.stats.feedback.different,
		],
		[1, 1, 0, 1],
	);
});
test("撤回后重比，迟到采纳、排队编辑和正常出队只记一次", () => {
	const message = (text) => ({
		source: { kind: "user" },
		content: [{ type: "text", text }],
	});
	const add = { target: "next-turn", start: 0, inserted: [message("B")] };
	const cancel = { ...add, removedCount: 1, outcome: "canceled", inserted: [] };
	for (const accepted of ["before", "late", "after"]) {
		const d = new Demand();
		done(d, suggestion);
		d.action("A", "r", "shown");
		if (accepted === "before") d.action("A", "r", "accepted");
		d.observeQueue("A", add, true);
		if (accepted === "late") d.action("A", "r", "accepted");
		d.observeQueue("A", { ...cancel, start: 1 }, true);
		d.observeQueue("A", { ...cancel, target: "next-step" }, true);
		assert.equal(
			d.stats.feedback[accepted === "after" ? "skipped" : "different"],
			1,
		);
		d.observeQueue("A", cancel, true);
		assert.deepEqual(d.stats.feedback, totals().feedback);
		if (accepted === "after") d.action("A", "r", "accepted");
		d.observeQueue("A", add, true);
		d.observeQueue(
			"A",
			{ ...cancel, inserted: [message(suggestion.text)] },
			true,
		);
		d.observeQueue("A", { ...cancel, outcome: undefined }, true);
		d.observeQueue("A", cancel, true);
		assert.deepEqual(d.stats.feedback, { ...totals().feedback, exact: 1 });
		assert.equal(d.stats.accepted, 1);
		assert.equal(d.stats.shown, 1);
	}
});
test("T19 内容和参数不兼容不会触发临时冷却后的重试", () => {
	for (const code of ["UNSUPPORTED_OPTION", "UNSUPPORTED_CONTENT"]) {
		const d = new Demand();
		const out = failureOf({ failure: { code } });
		assert.equal(
			out.kind,
			code === "UNSUPPORTED_CONTENT" ? "capacity" : "config",
		);
		done(d, out);
		assert.equal(can(d, route, 990000), false);
		assert.equal(d.canStart("A", "next", route, 990000), true);
	}
});
test("首个打字事件按任务去重，仅统计最终生成建议的任务和实际耗时", () => {
	const d = new Demand();
	let saves = 0;
	const track = () =>
		measureArrival(d.stats, () => {
			saves++;
		});
	const a = track();
	a.typing(false);
	a.typing(true);
	a.complete();
	a.complete();
	const b = track();
	b.complete();
	b.typing(true);
	b.typing(false);
	track().typing(false);
	track().complete();
	for (const ms of [1999, 2000, 4999, 5000])
		d.finish("A", "K", "r", route, suggestion, 0, ms);
	done(d, { kind: "empty" });
	done(d, { kind: "temporary" });
	assert.deepEqual(d.stats.timing, {
		early: 1,
		late: 1,
		under2: 1,
		under5: 2,
		slow: 1,
	});
	assert.equal(saves, 1);
});
test("旧统计不回填诊断，持久化仅累计新任务和已知输出", async () => {
	const old = {
		...legacyTotals(),
		tasks: 13,
		failed: 4,
		protocol: 4,
		output: 6766,
	};
	delete old.diagnostics;
	delete old.feedback;
	delete old.timing;
	let data = { format: 2, records: [], stats: old };
	const unit = {
		loadAll: async () => ({ global: data }),
		setGlobal: async (x) => {
			data = x;
		},
		close: async () => {},
	};
	const state = fixtureState(unit);
	await state.loaded;
	assert.equal(state.stats.protocol, 4);
	assert.deepEqual(state.stats.diagnostics, totals().diagnostics);
	assert.deepEqual(state.stats.feedback, totals().feedback);
	assert.deepEqual(state.stats.timing, totals().timing);

	function finish(out, n) {
		const m = startUsage(state.stats, route);
		m.update({ inputTokens: 1, outputTokens: 1 });
		m.update({ inputTokens: 1, outputTokens: n });
		const output = m.settle(state.stats, 0, false);
		assert.equal(m.settle(state.stats, 0, false), undefined);
		state.finish("s", "k", "id", route, out, 0, 10, output);
	}
	finish({ kind: "ready", text: "test" }, 20);
	finish({ kind: "empty" }, 6);
	finish({ kind: "temporary" }, 7);
	finish({ kind: "skip" }, 10);
	for (const issue of ["truncated", "json", "body", "tool", "ending"])
		finish({ kind: "protocol", issue, reduced: issue === "truncated" }, 100);
	state.finish(
		"old",
		"k",
		"id",
		route,
		{ kind: "protocol", issue: "json" },
		9,
		0,
		23,
	);
	await state.save();
	await state.close();
	const next = fixtureState(unit);
	await next.loaded;
	assert.equal(next.stats.protocol, 9);
	assert.equal(next.stats.output, 7309);
	assert.deepEqual(next.stats.diagnostics, {
		successOutput: 26,
		failureOutput: 507,
		truncated: 1,
		reduced: 1,
		json: 1,
		body: 1,
		tool: 1,
		ending: 1,
	});
	await next.close();
});

test("采纳后只对比同会话首条人工提交，重复入队与恢复不重计", async () => {
	const disk = storage();
	const d = await disk.open();
	const input = (text, kind = "user") => ({
		source: { kind },
		content: [{ type: "text", text }],
	});
	for (const [id, text] of [
		["1", "  相同内容  "],
		["2", "先看相同内容，再查别的"],
		["3", "换个话题"],
	]) {
		done(d, suggestion, id);
		d.action("A", id, "shown");
		d.action("A", id, "accepted");
		assert.equal(d.observeSubmission("B", [input(text)]), false);
		assert.equal(d.observeSubmission("A", [input(text, "retry")]), false);
		assert.ok(d.observeSubmission("A", [input(text), input("重复")]));
		assert.equal(d.observeSubmission("A", [input(text)]), false);
	}
	await d.save();
	await d.close();
	const b = await disk.open();
	assert.equal(b.observeSubmission("A", [input("重复")]), false);
	assert.deepEqual(b.stats.feedback, {
		exact: 1,
		expanded: 1,
		different: 1,
		skipped: 0,
	});
	assert.ok(!JSON.stringify([...b.records]).includes("换个话题"));
});
test("重开后按队列位置撤销对比，不保存消息正文", async () => {
	const disk = storage();
	const d = await disk.open();
	done(d, suggestion);
	d.action("A", "r", "accepted");
	const change = {
		target: "next-turn",
		start: 0,
		inserted: [
			{
				source: { kind: "user" },
				content: [{ type: "text", text: "撤回的正文" }],
			},
		],
	};
	d.observeQueue("A", change, true);
	d.observeQueue("A", change, true);
	await d.save();
	await d.close();
	const next = await disk.open();
	assert.ok(!JSON.stringify([...next.records]).includes("撤回的正文"));
	const remove = {
		...change,
		removedCount: 1,
		outcome: "canceled",
		inserted: [],
	};
	next.observeQueue("A", remove, true);
	assert.equal(next.stats.feedback.different, 1);
	next.observeQueue("A", remove, true);
	assert.equal(next.stats.feedback.different, 0);
	await next.close();
});
test("重置后旧建议与迟到通知不回填", () => {
	const d = new Demand();
	done(d, suggestion, "new");
	d.action("A", "new", "shown");
	d.observeSubmission("A", [{ source: { kind: "user" }, content: [] }]);
	d.stats = totals(1);
	assert.equal(
		d.observeSubmission("A", [{ source: { kind: "user" }, content: [] }]),
		false,
	);
	assert.equal(d.action("A", "new", "accepted"), false);
	assert.deepEqual(d.stats.feedback, totals().feedback);
});

test("触发统计区分准备与调用，断开、输入、终止各最多计一次", () => {
	const s = totals(),
		row = s.triggers.other;
	const skipped = trackCall(row);
	skipped.end("canceled");
	skipped.send();
	assert.equal(row.calls, 0);
	const a = trackCall(row);
	a.typing();
	a.leave();
	assert.equal(row.typed + row.left, 0);
	a.send();
	a.send();
	a.typing();
	a.typing();
	a.leave();
	a.leave();
	a.end("timeout");
	a.end("canceled");
	const b = trackCall(row);
	b.send();
	b.end("canceled");
	b.typing();
	b.leave();
	assert.deepEqual(
		[row.started, row.calls, row.typed, row.left, row.timedOut, row.canceled],
		[3, 2, 1, 1, 1, 1],
	);
	assert.equal(s.triggers.reply.started, 0);
});
test("按来源使用同一份已知估价，重置不带回在途用量", () => {
	const s = totals(),
		row = s.triggers.reply;
	const create = () => {
		const m = startUsage(
			s,
			{ provider: "deepseek-account", model: "deepseek-flash" },
			row,
		);
		m.update({
			inputTokens: 2,
			outputTokens: 3,
			cacheReadTokens: 100,
			cacheWriteTokens: 0,
		});
		return m;
	};
	const m = create(),
		at = Date.parse("2027-01-01T00:00:00Z");
	m.settle(s, at, true);
	m.settle(s, at, true);
	create().settle(totals(1), at, true);
	create().settle(s, at, false);
	assert.deepEqual(
		[row.measured, row.priced, row.cnyNano],
		[2, 1, s.charges[0].nano],
	);
});
test("重启保留建议来源，提交后迟到采纳只计一次，重置后不回填", async () => {
	const disk = storage(),
		a = await disk.open();
	a.finish("A", "K", "r", route, suggestion, 0, 10, 0, 1000, "reply");
	await a.save();
	const b = await disk.open();
	assert.equal(b.degraded, false);
	b.observeSubmission("A", [
		{
			source: { kind: "user" },
			content: [{ type: "text", text: suggestion.text }],
		},
	]);
	b.forget("A");
	assert.ok(b.action("A", "r", "accepted"));
	assert.equal(b.action("A", "r", "accepted"), false);
	const row = b.stats.triggers.reply;
	assert.deepEqual([row.valid, row.shown, row.accepted], [1, 1, 1]);
	await b.save();
	const c = await disk.open();
	assert.deepEqual(c.stats.triggers, b.stats.triggers);
	c.stats = totals(1);
	await c.save();
	assert.deepEqual((await disk.open()).stats.triggers, totals().triggers);
});
