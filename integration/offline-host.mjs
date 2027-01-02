// 只观察等待状态与本地存储。用空投影截断发送路径，不提供任何模型服务。
import assert from "node:assert/strict";
import { mock } from "node:test";
import { setImmediate as tick } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { Context } from "@deepseek-ai/cordis";
import { remoteMethods } from "@deepseek-ai/dsh-typert-protocol";

const dist = process.env.DSH_OFFLINE_BUILD;
assert.ok(dist);
const { apply } = await import(pathToFileURL(`${dist}/dist/index.js`));
const { TYPERT } = await import(pathToFileURL(`${dist}/dist/typert.js`));
mock.timers.enable({ apis: ["setTimeout"] });
const c = new Context(),
	log = [],
	frames = [];
let attached = false,
	goal,
	open = null,
	turn = 0,
	reads = 0,
	persisted;
const s = {
	id: "session",
	header: { createdAt: 10 },
	isOwnSeq: () => true,
	get seq() {
		return log.length;
	},
	readEvents: async (from, to) => log.slice(from, to),
	requestHeader: () => ({ config: { provider: "local", model: "unused" } }),
	deriveMessages: () => {
		reads++;
		return [];
	},
};
const a = {
	session: s,
	inbox: { nextStep: [], nextTurn: [] },
	model: { current: () => ({ provider: "local", model: "unused" }) },
	status: "idle",
	whenIdle: async () => {},
};
const legacy = { options: { name: "dsh-composer-quill" }, disabled: true },
	config = { enabled: true };
c.provide("agents", {
	get: () => (attached ? a : undefined),
	turnBoundaryOf: () => ({ lastTurn: turn, openTurnStartSeq: open }),
});
c.provide("sessions", { get: () => (attached ? s : undefined) });
c.provide("goals", { get: () => goal });
c.provide("loader", { entries: () => [legacy] });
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
								loadAll: async () => ({ global: persisted }),
								setGlobal: async (data) => {
									persisted = data;
								},
								close: async () => {},
							},
			},
		}),
	},
});
apply(c, config);
assert.deepEqual(
	remoteMethods(c.composerQuillNext)
		.map((m) => m.method)
		.sort(),
	TYPERT.invocations.map((m) => m.method).sort(),
);
const { readable, writable } = new TransformStream(),
	writer = writable.getWriter(),
	life = new AbortController();
const owner = c.extend({
	invocation: {
		peer: { principal: { kind: "owner" } },
		uplink: () => readable,
	},
}).composerQuillNext;
const stream = owner.watch({ sessionId: s.id }, life.signal);
const consume = (async () => {
	for await (const f of stream) frames.push(f);
})();
async function settle() {
	await tick();
	await tick();
	await tick();
}
function event(type, data) {
	const e = { type, data, time: Date.now(), seq: log.length };
	log.push(e);
	if (attached) c.emit("session/event", s, e);
}
function next(kind, source = "user") {
	open = log.length;
	event("turn/start", { turn: ++turn });
	event("user/message", { source: { kind: source }, id: `u${turn}` });
	event("assistant/message", {
		message: {
			id: "a" + turn,
			source: { kind: "model", provider: "local", model: "unused" },
		},
	});
	open = null;
	event("turn/end", { turn, reason: { kind } });
}
const present = () => assert.ok(frames.at(-1)?.id);
const absent = () => assert.equal(frames.at(-1)?.id, "");
async function eligibility(eligible) {
	await writer.write({ eligible });
	await settle();
}
try {
	next("completed");
	await eligibility(true);
	absent();
	attached = true;
	await c.serial("agent/created", { agent: a });
	await settle();
	mock.timers.tick(600);
	await settle();
	absent();
	assert.equal(reads, 0);
	assert.equal((await owner.manage("inspect")).setupRequired, true);
	config.setupV1 = true;
	c.emit("loader/volatile-update", []);
	assert.equal((await owner.manage("inspect")).setupRequired, false);
	await settle();
	present();
	mock.timers.tick(499);
	await settle();
	assert.equal(reads, 0);
	await eligibility(false);
	mock.timers.tick(50);
	await eligibility(true);
	mock.timers.tick(499);
	await settle();
	assert.equal(reads, 0);
	mock.timers.tick(1);
	await settle();
	assert.equal(reads, 1);
	const inspected = await owner.manage("inspect");
	assert.equal(inspected.latest.result, "skip");
	assert.equal(inspected.triggers.other.started, 1);
	assert.equal(inspected.triggers.other.calls, 0);
	assert.equal(inspected.triggers.reply.started, 0);
	assert.equal(inspected.latest.model, "unused");
	assert.equal(persisted.stats.latest, undefined);
	assert.equal((await owner.manage("reset")).latest, undefined);
	for (const kind of ["aborted", "error", "max-tokens"]) {
		next(kind);
		await settle();
		present();
		const before = reads;
		mock.timers.tick(499);
		await settle();
		assert.equal(reads, before);
		mock.timers.tick(1);
		await settle();
		assert.equal(reads, before + 1);
	}
	const before = reads;
	next("completed");
	await settle();
	assert.equal(reads, before + 1);
	next("completed", "runtime-context");
	await settle();
	absent();
	for (const queue of Object.values(a.inbox)) {
		queue.push({});
		next("completed");
		await settle();
		absent();
		queue.length = 0;
	}
	goal = { phase: "active", activation: "armed" };
	next("completed");
	await settle();
	absent();
	goal = undefined;
	c.emit("agent/paused", { agent: a, id: "approval" });
	next("completed");
	await settle();
	absent();
	c.emit("agent/resumed", { agent: a, id: "approval" });
	await settle();
	present();
	legacy.disabled = false;
	assert.equal(owner.availability(), "conflict");
	await settle();
	absent();
	legacy.disabled = true;
	assert.equal(owner.availability(), "clear");
	await settle();
	present();
	config.enabled = false;
	c.emit("loader/volatile-update", []);
	next("completed");
	await settle();
	absent();
	config.enabled = true;
	c.emit("loader/volatile-update", []);
	await settle();
	present();
	// 历史检查已经排队时启用限制，不能在等待结束后继续发起请求。
	const prior = reads;
	config.replyOnly = true;
	c.emit("loader/volatile-update", []);
	mock.timers.tick(500);
	await settle();
	absent();
	await eligibility(false);
	await eligibility(true);
	absent();
	next("aborted");
	await settle();
	mock.timers.tick(1000);
	await settle();
	absent();
	await eligibility(false);
	next("completed");
	await settle();
	await eligibility(true);
	mock.timers.tick(1000);
	await settle();
	assert.equal(reads, prior);
	const replies = (await owner.manage("inspect")).triggers.reply.started;
	next("completed");
	await settle();
	assert.equal(reads, prior + 1);
	assert.equal(
		(await owner.manage("inspect")).triggers.reply.started,
		replies + 1,
	);
	await eligibility(false);
	await eligibility(true);
	mock.timers.tick(1000);
	await settle();
	assert.equal(reads, prior + 1);
	open = log.length;
	event("turn/start", { turn: ++turn });
	event("user/message", { source: { kind: "user" }, id: "no-reply" });
	open = null;
	event("turn/end", { turn, reason: { kind: "completed" } });
	await settle();
	assert.equal(reads, prior + 1, "不允许使用上一轮模型锚点");
	config.replyOnly = false;
	c.emit("loader/volatile-update", []);
	await eligibility(false);
	await eligibility(true);
	present();
	const id = frames.at(-1).id;
	event("session/title", {});
	event("compaction/summary", {});
	await settle();
	assert.equal(frames.at(-1).id, id);
	await owner.manage("clear");
	await settle();
	absent();
	mock.timers.tick(2000);
	await settle();
	absent();
	await eligibility(false);
	await eligibility(true);
	present();
	a.status = "running";
	c.emit("agent/status", { agent: a, status: a.status });
	await settle();
	absent();
	a.status = "idle";
	c.emit("agent/status", { agent: a, status: a.status });
	await settle();
	present();
	open = log.length;
	event("turn/start", { turn: ++turn });
	await settle();
	absent();
	const guest = c.extend({
		invocation: { peer: { principal: { kind: "guest" } } },
	}).composerQuillNext;
	assert.throws(() => guest.manage("clear"), /Owner/);
	assert.equal(c.get("llm"), undefined);
	assert.ok(persisted);
	console.log(
		"PASS T01/T02/T03/T17/T22 history, passive wait, immediate, cancellation, controls (no LLM)",
	);
} finally {
	life.abort();
	await writer.close();
	await consume;
	await c.fiber.dispose();
	mock.timers.reset();
}
