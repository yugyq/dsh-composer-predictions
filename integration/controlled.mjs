// 仅在批次授权后运行。模拟路由唯一，无网络或真实服务回退。
import assert from "node:assert/strict";
import { appendFileSync, existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { setTimeout as wait } from "node:timers/promises";
import { Context } from "@deepseek-ai/cordis";
import { TypertGatewayService } from "@deepseek-ai/dsh-api-gateway";
import { RemoteStream } from "@deepseek-ai/dsh-api-gateway/client";
import { LlmAdapter, LlmRuntime } from "@deepseek-ai/dsh-llm";
import { remoteMethods } from "@deepseek-ai/dsh-typert-protocol";
import { apply } from "../dist/index.js";
import { TYPERT } from "../dist/typert.js";
import { prompt } from "../src/core/prompt.ts";

if (!process.argv.includes("--approved-local"))
	throw Error("Requires explicit batch approval");
const require = createRequire(import.meta.url);
const { JSDOM } = require("jsdom");
const dom = new JSDOM(
	'<div data-composer-card data-composer-session="fixture"><div id="mount"></div><div data-input-scroll><div tabindex="0" contenteditable="true"></div></div><div data-composer-placeholder></div></div>',
	{ pretendToBeVisual: true },
);
const { window } = dom;
Object.assign(globalThis, {
	window,
	document: window.document,
	HTMLElement: window.HTMLElement,
	cancelAnimationFrame: window.cancelAnimationFrame,
	requestAnimationFrame: window.requestAnimationFrame,
});
const React = require("react"),
	{ createRoot } = require("react-dom/client"),
	{ flushSync } = require("react-dom");
const trialBatch = process.argv.includes("--stage3-batch1");
const limit = trialBatch ? 24 : 40;
const budget = new URL(
	trialBatch ? "../.stage2/stage3-batch1.count" : "../.stage2/count",
	import.meta.url,
);
const tally = () => (existsSync(budget) ? readFileSync(budget).length : 0);
const planned = process.argv.includes("--connect")
	? 0
	: process.argv.includes("--extra")
		? 2
		: 11;
assert.ok(tally() + planned <= limit, "Insufficient approved calls");
const times = [];
const trace = {
	prepare: 0,
	dispatch: 0,
	tools: 0,
	entry: 0,
	writes: 0,
	agent: 0,
	turns: 0,
	aborts: 0,
};
const route = { provider: "fixture", model: "local" };
const tool = {
	name: "count",
	description: "In-memory counter",
	parameters: { type: "object", properties: {} },
};
const ctx = new Context();
const log = [],
	history = [],
	requests = [],
	frames = [],
	errors = [];
let scenario = "normal",
	turn = 0,
	eligible = false;
const txt = (text) => ({ type: "text", text });
const good = "继续检查 tool-call";
const delta = (value = good) => ({
	type: "text-delta",
	index: 0,
	text: JSON.stringify({ suggestion: value }),
});
const finish = (kind = "stop") => ({ type: "finish", reason: { kind } });
class Local extends LlmAdapter {
	async resolveModel(provider, id) {
		assert.equal(provider, "fixture");
		assert.equal(id, "local");
		if (tally() >= limit) throw Error("batch limit");
		appendFileSync(budget, "1");
		trace.prepare++;
		return { provider, id, name: id, context: { contextWindow: 4096 } };
	}
	async *stream(options) {
		trace.dispatch++;
		requests.push(options);
		const mode = scenario;
		const timing = { start: performance.now() };
		times.push(timing);
		options.signal.addEventListener(
			"abort",
			() => {
				trace.aborts++;
				timing.abort = performance.now() - timing.start;
			},
			{ once: true },
		);
		if (["timeout", "cancel", "slow"].includes(mode))
			await wait(mode === "timeout" ? 10150 : 100);
		times.at(-1).arrived = performance.now() - timing.start;
		if (mode === "limit") {
			throw Object.assign(new Error("context exceeded"), {
				code: "CONTEXT_WINDOW_EXCEEDED",
			});
		}
		if (mode !== "delta") yield delta(mode === "null" ? null : good);
		if (mode === "mixed")
			yield { type: "block-start", index: 1, blockType: "tool-call" };
		if (mode === "delta")
			yield {
				type: "tool-call-delta",
				id: "call",
				index: 1,
				argumentsDelta: "",
			};
		if (mode === "missing") return;
		yield finish(mode === "truncated" ? "max-tokens" : "stop");
	}
}
new LlmRuntime(ctx);
ctx.llm.registerAdapter(["fixture"], new Local(ctx));
const session = {
	get seq() {
		return log.length;
	},
	readEvents: async (from, to) => log.slice(from, to),
	id: "fixture",
	header: {},
	isOwnSeq: (seq) => seq >= 0,
	requestHeader: () => ({ config: route, tools: [tool] }),
	deriveMessages: () => history.slice(),
	toolHistory: () => ({ tools: [tool], updates: [] }),
	append(type, data) {
		trace.writes++;
		if (type === "turn/start") trace.turns++;
		const event = { time: Date.now(), seq: log.length, type, data };
		log.push(event);
		ctx.emit("session/event", session, event);
	},
};
let goal;
const agent = {
	session,
	status: "idle",
	inbox: { nextStep: [], nextTurn: [] },
	model: { current: () => route },
	whenIdle: async () => {},
	followup() {
		trace.agent++;
	},
	steer() {
		trace.agent++;
	},
};
ctx.provide("sessions", {
	get: (id) => (id === session.id ? session : undefined),
});
ctx.provide("agents", {
	get: (id) => (id === session.id ? agent : undefined),
	turnBoundaryOf: () => ({ lastTurn: turn, openTurnStartSeq: null }),
});
ctx.provide("goals", { get: () => goal });
const tools = {
	execute(name) {
		trace.entry++;
		assert.equal(name, tool.name);
		trace.tools++;
	},
};
ctx.provide("tools", tools);
ctx.tools.execute("count");
agent.followup();
session.append("turn/start", { turn: 0 });
assert.deepEqual(
	[trace.entry, trace.tools, trace.agent, trace.writes, trace.turns],
	[1, 1, 1, 1, 1],
);
log.length = 0;
for (const key in trace) trace[key] = 0;
ctx.provide("typert", {
	resources: { entries: () => [{ kind: "session", field: "sessionId" }] },
	local: new Map([["composerQuillNext/watch", TYPERT.invocations[0]]]),
});
ctx.provide("remoteAccess", {
	decide: ({ resources }) => {
		assert.equal(resources[0].kind, "session");
		assert.equal(resources[0].id, session.id);
		return { kind: "deny", reason: "fixture" };
	},
});
new TypertGatewayService(ctx, {});
apply(ctx);
const method = remoteMethods(ctx.composerQuillNext).find(
	(m) => m.method === "watch",
);
const desc = TYPERT.invocations.find((d) => d.method === "watch");
assert.equal(method.method, desc.method);
const peer = new AbortController();
await assert.rejects(
	ctx.typertGateway.stream({
		...desc,
		args: { request: { sessionId: session.id } },
		peer: {
			id: "restricted",
			signal: peer.signal,
			principal: { kind: "guest" },
		},
	}),
	(e) => e.code === "remote-access/denied",
);
async function cached() {
	const life = new AbortController();
	const stream = await ctx.typertGateway.stream({
		...desc,
		args: { request: { sessionId: session.id } },
		peer: { id: "snapshot", signal: life.signal, principal: { kind: "owner" } },
		uplink: new TransformStream().readable,
	});
	try {
		for await (const frame of stream) return frame.text;
	} finally {
		life.abort();
	}
}
let client, Anchor;
const remote = {
	async $mount(info) {
		assert.equal(info.descriptors[0].id, desc.id);
		return async () => {};
	},
	composerQuillNext: {
		watch(req, signal) {
			const input = desc.parameters[0].codec.create().parse(req);
			assert.equal(method.resources.session(input), session.id);
			const pipe = new TransformStream(),
				writer = pipe.writable.getWriter();
			const down = ctx.typertGateway.stream({
				...desc,
				args: { request: input },
				signal,
				peer: { id: "test", signal, principal: { kind: "owner" } },
				uplink: pipe.readable,
			});
			signal.addEventListener("abort", () => writer.close().catch(() => {}));
			return {
				send(msg) {
					if ("eligible" in msg) eligible = msg.eligible;
					void writer
						.write(desc.uplink.codec.create().parse(msg))
						.catch((e) => errors.push(e));
				},
				async *[Symbol.asyncIterator]() {
					for await (const f of await down) {
						frames.push(desc.result.create().parse(f));
						yield f;
					}
				},
			};
		},
	},
	$stream(options) {
		return new RemoteStream({ generation: { getSnapshot: () => 1 } }, options);
	},
};
const placeholder = document.querySelector("[data-composer-placeholder]");
const slots = {
	inject(_, fn) {
		fn();
	},
	register(opts, component) {
		if (opts.name === "conversation.input.overlay") Anchor = component;
		else if (opts.select?.({ sessionId: session.id })) {
			const el = component();
			const span = document.createElement("span");
			span.dataset.prediction = el.props["data-prediction"];
			span.textContent = el.props.children;
			placeholder.append(span);
			return () => span.remove();
		}
		return () => {};
	},
};
window.__ModuleLoader__ = {
	load({ factory }) {
		client = factory((name) => {
			assert.equal(name, "react");
			return React;
		});
	},
};
await import("../dist/client.js");
client.apply({
	get: (name) =>
		name === "remote:composerQuillNext" ? remote.composerQuillNext : undefined,
	slots,
	remote,
	effect: (fn) => fn(),
	locale: { register: () => () => {}, bind: () => (key) => key },
});
const root = createRoot(document.getElementById("mount"));
const state = {
	draft: "",
	phase: "plain",
	draftRev: 0,
	attachmentIds: [],
	occurrences: [],
	queue: [],
};
const props = {
	sessionId: session.id,
	useInput: (fn) => fn(state),
	inputActions: {
		captureInsertion: () => ({ draftRev: state.draftRev, start: 0, end: 0 }),
		insertText(text) {
			state.draft = text;
			state.draftRev++;
			return true;
		},
	},
};
function render() {
	flushSync(() => root.render(React.createElement(Anchor, props)));
}
async function until(fn, ms = 900) {
	const start = performance.now();
	while (!fn()) {
		if (errors.length) throw errors[0];
		if (performance.now() - start > ms)
			throw Error(
				"timeout " +
					scenario +
					" " +
					JSON.stringify({ trace, eligible, frames: frames.length }),
			);
		await wait(8);
	}
}
render();
await until(() => eligible && frames.length);
if (process.argv.includes("--connect")) {
	root.unmount();
	await ctx.fiber.dispose();
	dom.window.close();
	console.log("connected");
	process.exit(0);
}
console.log("READY", tally());
const ed = document.querySelector("[contenteditable]");
function key(key) {
	ed.focus();
	const e = new window.KeyboardEvent("keydown", {
		key,
		cancelable: true,
		bubbles: true,
	});
	ed.dispatchEvent(e);
	return e.defaultPrevented;
}
const append = (type, data) => session.append(type, data);
let origin = "user";
const send = (role, content) => {
	const m = {
		role,
		content,
		id: "m" + log.length,
		source: {
			...(role === "assistant" ? route : {}),
			kind: role === "assistant" ? "model" : role === "user" ? origin : role,
		},
	};
	history.push(m);
	append(
		role + "/message",
		role === "user" ? m : { turn, step: 1, message: m },
	);
};
function next(source = "user") {
	append("turn/start", { turn: ++turn });
	append("step/start", { turn, step: 1 });
	origin = source;
	send("user", [txt("synthetic " + turn)]);
	if (!history.some((m) => m.id === "tool")) {
		send("assistant", [
			{ type: "tool-call", id: "old", name: "count", arguments: "{}" },
		]);
		const m = {
			role: "tool",
			id: "tool",
			source: { kind: "tool", toolCallId: "old" },
			content: [txt("past result")],
		};
		history.push(m);
		append("tool/result", { turn, step: 1, message: m });
	}
	send("assistant", [txt("ready")]);
	append("turn/end", { turn, reason: { kind: "completed" } });
}
function baseline() {
	return [
		trace.writes,
		trace.turns,
		trace.entry,
		trace.tools,
		trace.agent,
		JSON.stringify(log),
		JSON.stringify(history),
	];
}
async function run(mode) {
	scenario = mode;
	const before = trace.prepare,
		start = frames.length,
		pre = trace.writes,
		preTurns = trace.turns;
	next();
	assert.equal(trace.writes - pre, turn === 1 ? 7 : 5);
	assert.equal(trace.turns - preTurns, 1);
	let snapshot = baseline();
	await until(() => trace.dispatch === before + 1);
	const req = requests.at(-1);
	assert.equal(req.messages.at(-1).content[0].text, prompt);
	assert.equal(
		req.messages.filter((m) => m.content.some((b) => b.text === prompt)).length,
		1,
	);
	assert.equal(req.messages.at(-2).id, history.at(-1).id);
	assert.ok(req.messages.some((m) => m.id === "tool"));
	assert.equal(req.tools[0].name, "count");
	assert.equal(req.maxTokens, 4096);
	assert.equal(req.sessionId, undefined);
	if (mode === "normal") {
		await until(() => placeholder.textContent === good);
		assert.equal(await cached(), good);
		ed.dispatchEvent(
			new window.CompositionEvent("compositionstart", { bubbles: true }),
		);
		await until(() => !placeholder.textContent);
		assert.equal(key("Tab"), false);
		ed.dispatchEvent(
			new window.CompositionEvent("compositionend", { bubbles: true }),
		);
		await until(() => placeholder.textContent === good);
		assert.equal(key("Tab"), true);
		assert.equal(state.draft, good);
		render();
		await until(() => !eligible && !placeholder.textContent);
		state.draft = "";
		state.draftRev++;
		render();
		await until(() => eligible && placeholder.textContent === good);
		assert.equal(key("Escape"), false);
		assert.equal(placeholder.textContent, good);
		await wait(525);
	} else {
		if (mode === "cancel") {
			assert.deepEqual(baseline(), snapshot);
			append("turn/start", { turn: ++turn });
			snapshot = baseline();
		}
		await wait(mode === "timeout" ? 10300 : mode === "cancel" ? 185 : 70);
		assert.equal(placeholder.textContent, "");
		assert.ok(!frames.slice(start).some((f) => f.text));
		if (["timeout", "cancel"].includes(mode)) {
			assert.equal(req.signal.aborted, true);
			const { abort, arrived } = times.at(-1);
			console.log(mode, Math.round(abort), Math.round(arrived));
			assert.ok(abort < arrived);
			if (mode === "timeout") assert.ok(abort >= 9800 && abort < 10140);
		}
	}
	assert.equal(await cached(), mode === "normal" ? good : null);
	assert.equal(trace.prepare, before + 1);
	assert.equal(trace.dispatch, before + 1);
	assert.deepEqual(baseline(), snapshot);
	console.log("PASS", mode, trace.dispatch);
}
if (!process.argv.includes("--extra")) {
	for (const mode of [
		"normal",
		"null",
		"mixed",
		"delta",
		"truncated",
		"missing",
		"limit",
		"cancel",
		"timeout",
	])
		await run(mode);
}
const count = trace.prepare;
for (const reason of ["queue", "activeGoal", "automatic", "paused"]) {
	if (reason === "queue") agent.inbox.nextTurn.push({});
	if (reason === "activeGoal") goal = { phase: "active", activation: "armed" };
	if (reason === "paused") ctx.emit("agent/paused", { agent, id: "pause" });
	next(reason === "automatic" ? "runtime-context" : "user");
	await wait(35);
	agent.inbox.nextTurn.length = 0;
	goal = undefined;
	if (reason === "paused") ctx.emit("agent/resumed", { agent, id: "pause" });
	await wait(25);
	assert.equal(trace.prepare, count, reason);
	console.log("SKIP", reason);
}
function draft(value) {
	state.draft = value;
	state.draftRev++;
	render();
}
scenario = "slow";
draft("not sent");
await until(() => !eligible);
next();
const snapshot = baseline();
await wait(555);
assert.equal(trace.prepare, count);
draft("");
await until(() => eligible);
await wait(275);
draft("typing");
await until(() => !eligible);
await wait(290);
assert.equal(trace.prepare, count);
const since = performance.now();
draft("");
await until(() => trace.dispatch === count + 1);
assert.ok(performance.now() - since >= 490);
draft("keep");
await until(() => !eligible);
await wait(160);
assert.equal(placeholder.textContent, "");
assert.equal(await cached(), good);
assert.equal(state.draft, "keep");
draft("");
await until(() => placeholder.textContent === good);
assert.ok(key("ArrowRight"));
assert.equal(state.draft, good);
render();
await until(() => !eligible);
assert.deepEqual(baseline(), snapshot);
assert.equal(trace.prepare, count + 1);
console.log("PASS wait, hidden, cache, ArrowRight");
draft("");
await until(() => eligible);
next();
const last = baseline();
await until(() => trace.dispatch === count + 2);
root.unmount();
await ctx.fiber.dispose();
await wait(180);
assert.ok(times.at(-1).abort < times.at(-1).arrived);
assert.equal(placeholder.textContent, "");
assert.equal(trace.dispatch, count + 2);
assert.deepEqual(baseline(), last);
assert.deepEqual([trace.agent, trace.tools, trace.entry], [0, 0, 0]);
dom.window.close();
assert.deepEqual(errors, []);
console.log("PASS unload", trace, "total", tally());
