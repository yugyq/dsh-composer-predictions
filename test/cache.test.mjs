import assert from "node:assert/strict";
import { test } from "node:test";
import { ledger, quote, record, startUsage } from "../src/core/usage.ts";
import { basis, recent } from "../src/host/context.ts";
import { officialRoute } from "../src/host/preferences.ts";
import { acceptsEffort, modelOf } from "../src/host/request.ts";
import { LocalState } from "../src/host/storage.ts";

const route = { provider: "deepseek-account", model: "deepseek-flash" };
const u = {
	inputTokens: 1000,
	cacheReadTokens: 9000,
	cacheWriteTokens: 0,
	outputTokens: 100,
	reasoningTokens: 90,
};
const wall = (hh, date = "2026-12-29") =>
	Date.parse(date + "T" + hh + ":00+08:00");
test("T08 实际请求结束锚点跨轮复用，拒绝失败尝试、未完成请求头和来源冲突", async () => {
	const log = [];
	const session = {
		header: { createdAt: 1 },
		get seq() {
			return log.length;
		},
		readEvents: async (i, j) => log.slice(i, j),
		requestHeader: () => ({ config: { ...route, reasoningEffort: "max" } }),
	};
	const push = (type, data = {}, time = 1) =>
		log.push({ seq: log.length, time, type, data });
	push("turn/start");
	push("request/header");
	push(
		"assistant/message",
		{ message: { id: "a", source: { ...route, kind: "model" } } },
		100,
	);
	push("turn/start");
	push("user/message", { id: "b", source: { kind: "user" } });
	push("turn/end", { reason: { kind: "aborted" } }, 900);
	const { anchor } = await basis(session);
	assert.equal(anchor.time, 100);
	assert.equal(recent(anchor, 99), false);
	assert.equal(recent(anchor, 100), true);
	assert.equal(recent(anchor, 100 + 14_400_000), true);
	assert.equal(recent(anchor, 100 + 86_400_000 - 1), true);
	assert.equal(recent(anchor, 100 + 86_400_000), false);
	assert.equal(modelOf({ session }, anchor).reasoningEffort, "max");
	assert.equal(modelOf({ session }, { ...anchor, model: "other" }), undefined);
	push("assistant/attempt");
	assert.equal((await basis(session)).anchor, undefined);
	push(
		"assistant/message",
		{ message: { id: "c", source: { ...route, kind: "model" } } },
		1200,
	);
	assert.equal((await basis(session)).anchor.time, 1200);
	push("request/header");
	assert.equal((await basis(session)).anchor, undefined);
});
test("T15 北京时间四个价格边界、节假日、别名和未知日历", () => {
	for (const [h, n] of [
		["08:59", 1],
		["09:00", 2],
		["11:59", 2],
		["12:00", 1],
		["14:00", 2],
		["17:59", 2],
		["18:00", 1],
	])
		assert.equal(quote(route, u, wall(h), true).nano, n * 1580000);
	for (const day of ["2026-10-01", "2027-02-09", "2026-12-27"])
		assert.equal(quote(route, u, wall("10:00", day), true).nano, 1580000);
	for (const model of ["deepseek-v4-flash", "deepseek-v4-flash-vision-exp"])
		assert.equal(
			quote({ ...route, model }, u, wall("10:00"), true).nano,
			3160000,
		);
	assert.equal(
		quote({ ...route, model: "deepseek-v4-pro" }, u, wall("12:00"), true).nano,
		7200000,
	);
	assert.equal(quote(route, u, wall("09:00", "2028-01-04"), true), undefined);
	assert.equal(quote(route, u, wall("09:00"), false), undefined);
	assert.equal(
		quote(route, { ...u, cacheWriteTokens: 50 }, wall("09:00"), true),
		undefined,
	);
	assert.equal(
		quote({ ...route, provider: "third" }, u, wall("09:00"), true),
		undefined,
	);
});
test("T15 单任务只结算最新有效快照，跨统计周期、取消及迟到不重复计入", () => {
	const stats = ledger(),
		meter = startUsage(stats, route);
	meter.update({ ...u, inputTokens: 300 });
	meter.update(u);
	meter.update(u);
	meter.update({ ...u, inputTokens: -1 });
	meter.settle(stats, wall("12:00"), true);
	meter.update(u);
	meter.settle(stats, wall("09:00"), true);
	assert.equal(stats.measured, 1);
	assert.equal(stats.output, 100);
	assert.equal(stats.charges[0].nano, 1580000);
	const second = startUsage(stats, route);
	second.update({ inputTokens: 800, outputTokens: 2 });
	second.settle(stats, 0, true);
	assert.equal(stats.complete, 1);
	assert.equal(stats.knownInput, 10000);
	assert.equal(stats.knownRead, 9000);
	const reset = ledger(),
		old = startUsage(stats, route);
	old.update(u);
	old.settle(reset, 0, true);
	assert.deepEqual(reset, ledger());
	assert.equal(stats.measured, 2);
});
test("T15 100/95/90 覆盖、按权重汇总、零价及分币种单来源结算", () => {
	const stats = ledger();
	for (let i = 0; i < 100; i++) {
		const m = startUsage(stats, {
			...route,
			reasoningEffort: i % 2 ? "max" : "off",
		});
		if (i < 95) m.update(i < 90 ? u : { ...u, cacheWriteTokens: 100 });
		m.settle(stats, wall("12:00"), true);
	}
	assert.deepEqual(
		[stats.tasks, stats.measured, stats.priced, stats.groups.length],
		[100, 95, 90, 1],
	);
	assert.equal(stats.knownInput, 950500);
	assert.equal(stats.knownRead, 855000);
	assert.equal(stats.charges[0].nano, 142200000);
	const zero = { currency: "USD", nano: 0 },
		plugin = { currency: "EUR", nano: 200 };
	record(stats, route, u, 0, true, zero, plugin);
	record(stats, route, u, 0, true, undefined, plugin);
	assert.deepEqual(stats.charges.slice(1), [
		{ ...zero, source: "native" },
		{ ...plugin, source: "plugin" },
	]);
	assert.deepEqual(stats.charges, stats.groups[0].charges);
});
test("T16 官方适配器端点覆盖和不可确认路由均不套价", () => {
	const options = { name: "@deepseek-ai/dsh-llm-deepseek-account", config: {} };
	let override;
	const ctx = {
		get: (k) =>
			k === "loader"
				? { entries: () => [{ options, disabled: false }] }
				: { get: () => override },
	};
	assert.ok(officialRoute(ctx, route.provider));
	override = { value: "https://example.invalid" };
	assert.ok(!officialRoute(ctx, route.provider));
	options.config.baseURL = "https://api.deepseek.com/anthropic";
	assert.ok(officialRoute(ctx, route.provider));
	options.config.baseURL = "https://example.invalid";
	assert.ok(!officialRoute(ctx, route.provider));
});
test("T04/T16 隔离旧格式，失败后重试，未知格式只读", async () => {
	let data = {
		records: [["old", { key: "k", kind: "rejected" }]],
		stats: {
			cycle: 1,
			tasks: 5,
			valid: 3,
			shown: 2,
			accepted: 1,
			failed: 1,
			protocol: 0,
			elapsed: 23,
			input: 123,
			output: 5,
			measured: 4,
		},
	};
	let fail = true,
		writes = 0;
	const unit = {
		loadAll: async () => ({ global: data }),
		setGlobal: async (v) => {
			if (fail) throw Error();
			writes++;
			data = v;
		},
		close: async () => {},
	};
	let metrics;
	const extra = {
		loadAll: async () => ({ global: metrics }),
		setGlobal: async (v) => {
			metrics = v;
		},
		close: async () => {},
	};
	const open = async () => {
		const state = new LocalState({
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
		await state.loaded;
		return state;
	};
	const state = await open();
	assert.equal(state.degraded, true);
	assert.equal(state.records.size, 0);
	await state.save();
	assert.equal(writes, 0);
	assert.equal(data.stats.tasks, 5);
	data = undefined;
	const fresh = await open();
	await fresh.save();
	assert.equal(fresh.degraded, true);
	assert.equal(writes, 0);
	fail = false;
	await fresh.save();
	assert.equal(data.format, 2);
	assert.equal(metrics.format, 1);
	assert.equal(data.stats.tasks, 0);
	fresh.records.set("new", { key: "n", kind: "empty" });
	await fresh.save();
	assert.ok((await open()).records.has("new"));
	assert.equal(writes, 2);
	data.format = 3;
	const future = await open();
	assert.ok(future.degraded);
	await future.save();
	assert.equal(writes, 2);
});
test("T08 非推理模型不指定档位，不猜测缺失默认值或降档", () => {
	const reasoning = { efforts: [{ id: "off" }, { id: "max" }] };
	assert.equal(acceptsEffort(undefined), true);
	assert.equal(acceptsEffort("off"), false);
	assert.equal(acceptsEffort(undefined, reasoning), false);
	assert.equal(acceptsEffort("high", reasoning), false);
	assert.equal(acceptsEffort("max", reasoning), true);
});
