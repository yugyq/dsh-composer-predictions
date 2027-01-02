// 预置的是上次已落盘的状态，不注入模型或请求响应。

import assert from "node:assert/strict";
import { mock } from "node:test";
import { setImmediate as tick } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { Context } from "@deepseek-ai/cordis";
import { routeKey, totals } from "../src/core/demand.ts";
import { basis } from "../src/host/context.ts";

const { apply } = await import(
	pathToFileURL(`${process.env.DSH_OFFLINE_BUILD}/dist/index.js`)
);
mock.timers.enable({ apis: ["Date", "setTimeout"], now: 20000 });
const events = [
	{ type: "turn/start", seq: 0, data: { turn: 1 } },
	{
		type: "user/message",
		seq: 1,
		data: { source: { kind: "user" }, id: "user1" },
	},
	{
		type: "assistant/message",
		time: 19000,
		seq: 2,
		data: {
			message: {
				id: "answer",
				source: { kind: "model", provider: "a", model: "b" },
			},
		},
	},
	{
		type: "turn/end",
		seq: 3,
		data: { turn: 1, reason: { kind: "completed" } },
	},
];
let reads = 0,
	projection = 0,
	delay;
const session = {
	id: "local",
	header: { createdAt: 1 },
	seq: 4,
	readEvents: async (i, j) => {
		reads++;
		if (delay) await delay.promise;
		return events.slice(i, j);
	},
	isOwnSeq: () => true,
	requestHeader: () => ({ config: route }),
	deriveMessages: () => {
		projection++;
		return [];
	},
};
const { key } = await basis(session);
const route = { provider: "a", model: "b" };
const a = {
	session,
	status: "idle",
	inbox: { nextStep: [], nextTurn: [] },
	model: { current: () => route },
};
const { triggers, ...stats } = totals();
assert.ok(triggers);
let stored;
function seed(fields) {
	stored = { format: 2, records: [[session.id, { key, ...fields }]], stats };
}
const settle = async () => {
	for (let i = 0; i < 4; i++) await tick();
};
async function mount(persistence) {
	const c = new Context();
	c.provide("loader", { entries: () => [] });
	c.provide("sessions", {
		get: (id) => (id === session.id ? session : undefined),
	});
	if (persistence) c.provide("sessionPersistence", persistence);
	c.provide("agents", {
		get: () => a,
		turnBoundaryOf: () => ({ openTurnStartSeq: null }),
	});
	c.provide("storage", {
		backend: {
			get: () => ({
				kv: {
					open: async ({ name }) =>
						name !== "composer_quill_next"
							? {
									loadAll: async () => ({}),
									setGlobal: async () => {},
									close: async () => {},
								}
							: {
									loadAll: async () => ({ global: structuredClone(stored) }),
									setGlobal: async (value) => {
										stored = value;
									},
									close: async () => {},
								},
				},
			}),
		},
	});
	const config = {};
	apply(c, config);
	const clients = [];
	async function connect() {
		const { readable, writable } = new TransformStream(),
			writer = writable.getWriter(),
			life = new AbortController(),
			snapshots = [];
		const owner = c.extend({
			invocation: {
				peer: { principal: { kind: "owner" } },
				uplink: () => readable,
			},
		}).composerQuillNext;
		const stream = owner.watch({ sessionId: session.id }, life.signal);
		const loop = (async () => {
			for await (const item of stream) snapshots.push(item);
		})();
		const send = async (msg) => {
			await writer.write(msg);
			await settle();
		};
		clients.push(async () => {
			life.abort();
			await writer.close();
			await loop;
		});
		await send({ eligible: true });
		return { send, latest: () => snapshots.at(-1), owner };
	}
	return {
		connect,
		config,
		c,
		async close() {
			for (const end of clients) await end();
			assert.equal(c.get("llm"), undefined);
			await c.fiber.dispose();
		},
	};
}
try {
	seed({
		kind: "ready",
		id: "r",
		text: "缓存",
		cycle: 0,
		shown: false,
		accepted: false,
	});
	// 历史结果跨越生成窗口后仍可在两个窗口恢复。
	mock.timers.tick(86_400_000);
	let host = await mount();
	host.config.replyOnly = true;
	const first = await host.connect(),
		second = await host.connect();
	for (const w of [first, second]) {
		assert.deepEqual(w.latest(), { id: "r", text: "缓存" });
		await w.send({ shown: "r" });
		await w.send({ accepted: "r" });
	}
	const report = await first.owner.manage("inspect");
	assert.equal(report.setupRequired, false);
	assert.equal(report.shown, 1);
	assert.equal(report.accepted, 1);
	await first.owner.manage("clear");
	await settle();
	assert.equal(second.latest().text, null);
	await host.close();
	host = await mount();
	let client = await host.connect();
	assert.equal(client.latest().text, null);
	mock.timers.tick(1000);
	await settle();
	assert.equal(projection, 0);
	await host.close();
	seed({ kind: "running" });
	host = await mount();
	client = await host.connect();
	mock.timers.tick(1000);
	await settle();
	assert.equal(projection, 0);
	assert.equal((await client.owner.manage("inspect")).tasks, 0);
	await host.close();
	events[2].time = Date.now();
	for (const kind of ["empty", "protocol", "temporary", "config"]) {
		seed(
			kind === "empty"
				? { kind }
				: {
						kind,
						route: routeKey(route),
						...(kind === "config" ? { key: "answer" } : {}),
						...(kind === "temporary" ? { until: Date.now() + 40000 } : {}),
					},
		);
		host = await mount();
		client = await host.connect();
		mock.timers.tick(60000);
		await settle();
		assert.equal(projection, 0);
		if (kind === "protocol") {
			host.config.route = { provider: "a", model: "another" };
			host.c.emit("loader/volatile-update", [["route"]]);
			mock.timers.tick(1000);
			await settle();
			assert.equal(projection, 0);
		}
		await client.send({ eligible: false });
		await client.send({ eligible: true });
		mock.timers.tick(499);
		await settle();
		assert.equal(projection, 0);
		mock.timers.tick(1);
		await settle();
		assert.equal(projection, kind === "temporary" ? 1 : 0);
		if (kind === "config") {
			events[2].data.message.id = "new-answer";
			await client.send({ eligible: false });
			await client.send({ eligible: true });
			mock.timers.tick(500);
			await settle();
			assert.equal(projection, 1);
			events[2].data.message.id = "answer";
		}
		projection = 0;
		await host.close();
	}
	seed({ kind: "running" });
	host = await mount();
	client = await host.connect();
	assert.ok(client.latest().id);
	mock.timers.tick(300);
	await client.send({ eligible: true });
	host.c.emit("agent/status", { agent: a, status: "idle" });
	await settle();
	mock.timers.tick(200);
	await settle();
	assert.equal(projection, 1);
	await host.close();
	seed({
		kind: "ready",
		id: "obsolete",
		text: "旧",
		cycle: 0,
		shown: false,
		accepted: false,
	});
	host = await mount();
	delay = Promise.withResolvers();
	const before = reads;
	client = await host.connect();
	assert.equal(reads, before + 1);
	await client.owner.manage("clear");
	delay.resolve();
	delay = undefined;
	await settle();
	assert.equal(client.latest().text, null);
	assert.equal(stored.records.length, 0);
	await host.close();
	// 只检查有记录且当前未加载的会话。普通释放和查询失败均不等于删除。
	const checked = [];
	stored = {
		format: 2,
		stats,
		records: ["local", "removed", "unloaded", "error"].map((id) => [
			id,
			{ key, kind: "rejected" },
		]),
	};
	host = await mount({
		stat: async (id) => {
			checked.push(id);
			if (id === "error") throw Error("offline");
			return id === "removed" ? undefined : {};
		},
	});
	host.c.emit("session/disposed", session);
	host.c.emit("session-persistence/flush", [
		"local",
		"unknown",
		"removed",
		"unloaded",
		"error",
	]);
	await settle();
	assert.deepEqual(checked, ["removed", "unloaded", "error"]);
	assert.deepEqual(
		stored.records.map(([id]) => id),
		["local", "unloaded", "error"],
	);
	await host.close();
	console.log(
		"PASS T03/T04/T08/T13/T15/T17/T19 restore, rejection, cooldown, revision and cross-window dedup",
	);
} finally {
	mock.timers.reset();
}
