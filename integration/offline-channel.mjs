// 两端用正式 Cordis 与 Gateway。仅以进程内管道连接，没有网络或 LLM 服务。

import assert from "node:assert/strict";
import { setImmediate as tick } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { Context } from "@deepseek-ai/cordis";
import { TypertGatewayService } from "@deepseek-ai/dsh-api-gateway";
import * as gateway from "@deepseek-ai/dsh-api-gateway/client";
import { remoteInfo } from "../src/shared/contract.ts";

const dir = process.env.DSH_OFFLINE_BUILD;
assert.ok(dir);
const host = await import(pathToFileURL(`${dir}/dist/index.js`));
const { TYPERT } = await import(pathToFileURL(`${dir}/dist/typert.js`));
const h = new Context(),
	web = new Context();
const log = [];
const session = {
	requestHeader: () => ({ config: { provider: "test", model: "test" } }),
	get seq() {
		return log.length;
	},
	readEvents: async (from, to) => log.slice(from, to),
	id: "a",
	header: {},
	isOwnSeq: () => true,
};
const agent = {
	session,
	status: "idle",
	model: { current: () => ({ provider: "test", model: "test" }) },
	inbox: { nextStep: [], nextTurn: [] },
	whenIdle: async () => {},
};
const legacy = { options: { name: "dsh-composer-quill" }, disabled: true };
const peer = {
	principal: { kind: "owner" },
	signal: new AbortController().signal,
	id: "offline",
};
const endpoint = (d) => `${d.namespace}/${d.method}`;
const descriptors = new Map(TYPERT.invocations.map((d) => [endpoint(d), d]));
h.provide("typert", {
	local: descriptors,
	resources: { entries: () => [{ kind: "session", field: "sessionId" }] },
});
const checks = [];
h.provide("remoteAccess", {
	decide: ({ resources }) => {
		checks.push(resources);
		return { kind: "deny", reason: "fixture" };
	},
});
new TypertGatewayService(h, {});
h.provide("loader", { entries: () => [legacy] });
h.provide("sessions", {
	get: (id) => (id === session.id ? session : undefined),
});
h.provide("agents", {
	get: (id) => (id === session.id ? agent : undefined),
	turnBoundaryOf: () => ({ lastTurn: 1, openTurnStartSeq: null }),
});
const config = host.Config({});
await h.plugin({
	inject: host.inject.filter((n) => n !== "llm"),
	apply(ctx) {
		host.apply(ctx, config);
	},
});
assert.equal(h.get("llm"), undefined);
const seen = [];
web.provide("connection", {
	interactions: "answer",
	start: () => ({ stop() {} }),
	registerGenerationSource: () => () => {},
	generation: { getSnapshot: () => 1 },
	rpc: {
		async call(path, name, payload, signal) {
			assert.equal(path, "/api");
			return {
				ok: true,
				value: await h.typertGateway.invoke({
					...descriptors.get(name),
					args: payload.args,
					peer,
					signal,
				}),
			};
		},
		async *open(path, name, payload, signal, uplink) {
			assert.equal(path, "/api");
			assert.equal(name, "composerPredictions/watch");
			const source = async function* () {
				for await (const item of uplink) {
					seen.push(item);
					yield item;
				}
			};
			yield* await h.typertGateway.stream({
				...descriptors.get(name),
				args: payload.args,
				peer,
				signal,
				uplink: source(),
			});
		},
	},
});
web.provide("typert", { remotes: { register: () => () => {} } });
await web.plugin(gateway);
let client;
await web.plugin({
	inject: ["remote"],
	apply(ctx) {
		client = ctx;
	},
});
try {
	await client.remote.$mount(remoteInfo);
	const service = client.get("remote:composerPredictions");
	assert.deepEqual(await service.availability(), { ok: true, value: "clear" });
	const watch = (id) =>
		service.watch({ sessionId: id }, new AbortController().signal);
	const missing = watch("unrelated");
	assert.deepEqual((await missing[Symbol.asyncIterator]().next()).value, {
		id: "",
		text: null,
	});
	missing.dispose();
	const report = await service.manage("inspect");
	assert.ok(report.ok);
	assert.equal(report.value.tasks, 0);
	const handle = watch("a"),
		reader = handle[Symbol.asyncIterator]();
	assert.deepEqual((await reader.next()).value, { id: "", text: null });
	handle.send({ eligible: false });
	const emit = (type, data) => {
		const e = { type, data, time: Date.now(), seq: log.length };
		log.push(e);
		h.emit("session/event", session, e);
	};
	emit("turn/start", { turn: 1 });
	emit("step/start", { turn: 1, step: 1 });
	emit("user/message", { id: "u", source: { kind: "user" } });
	emit("assistant/message", {
		message: {
			id: "a",
			source: { kind: "model", provider: "test", model: "test" },
		},
	});
	emit("turn/end", { turn: 1, reason: { kind: "aborted" } });
	handle.send({ eligible: true });
	await tick();
	await tick();
	let latest;
	for (let i = 0; i < 2; i++) {
		latest = (await reader.next()).value;
		if (latest?.id) break;
	}
	assert.ok(latest.id);
	assert.equal(latest.text, null);
	// 尚未生成正文的任务不能被另一端用任务编号拒绝。
	handle.send({ reject: latest.id });
	await tick();
	await tick();
	const probe = watch("a");
	assert.deepEqual((await probe[Symbol.asyncIterator]().next()).value, latest);
	probe.dispose();
	assert.ok((await service.manage("clear")).ok);
	assert.equal((await reader.next()).value.id, "");
	assert.deepEqual(seen, [
		{ eligible: false },
		{ eligible: true },
		{ reject: latest.id },
	]);
	handle.dispose();
	peer.principal = { kind: "guest" };
	const restricted = watch("a");
	await assert.rejects(
		restricted[Symbol.asyncIterator]().next(),
		(err) => err.code === "remote-access/denied",
	);
	assert.equal(checks[0][0].id, "a");
	assert.equal(h.get("llm"), undefined);
	console.log(
		"PASS T18 native client and Host gateway, duplex stream, denied session",
	);
} finally {
	await web.fiber.dispose();
	await h.fiber.dispose();
}
