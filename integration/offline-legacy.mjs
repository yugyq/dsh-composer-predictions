// 仅用进程内 Loader 夹具和受控模型流检查新版旧版互斥状态，没有网络或真实模型。
import assert from "node:assert/strict";
import { setImmediate as tick } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { Context } from "@deepseek-ai/cordis";

assert.ok(process.env.DSH_OFFLINE_BUILD);
const { apply } = await import(
	pathToFileURL(`${process.env.DSH_OFFLINE_BUILD}/dist/index.js`)
);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const settle = async () => {
	for (let i = 0; i < 5; i++) await tick();
};
async function waitFor(check, label, timeout = 2000) {
	const end = Date.now() + timeout;
	while (Date.now() < end) {
		await settle();
		if (check()) return;
		await sleep(20);
	}
	assert.fail(`timeout waiting for ${label}`);
}

const c = new Context();
const log = [];
const derived = [];
const route = { provider: "fixture", model: "local" };
let turns = 0;
const session = {
	id: "legacy-session",
	header: { createdAt: 1 },
	isOwnSeq: () => true,
	get seq() {
		return log.length;
	},
	readEvents: async (from, to) => log.slice(from, to),
	requestHeader: () => ({ config: route }),
	deriveMessages: () => derived,
	toolHistory: () => [],
};
const agent = {
	session,
	status: "idle",
	inbox: { nextStep: [], nextTurn: [] },
	model: { current: () => route },
	whenIdle: async () => {},
};
function event(type, data) {
	const item = { type, data, time: Date.now(), seq: log.length };
	log.push(item);
	c.emit("session/event", session, item);
}
function addTurn(userId, assistantId, userText, replyText) {
	const turn = ++turns;
	const now = Date.now();
	event("turn/start", { turn });
	event("user/message", {
		id: userId,
		source: { kind: "user" },
	});
	derived.push({
		id: userId,
		role: "user",
		content: [{ type: "text", text: userText }],
	});
	event("assistant/message", {
		message: {
			id: assistantId,
			time: now,
			source: { kind: "model", ...route },
		},
	});
	derived.push({
		id: assistantId,
		role: "assistant",
		content: [{ type: "text", text: replyText }],
	});
	event("turn/end", { turn, reason: { kind: "completed" } });
}

const requests = [];
let dropReplies = false;
let reply = "离线建议";
c.provide("llm", {
	async prepareCall(config, _signal, callback) {
		callback({}, {});
		return {
			config: { ...config },
			inputModalities: ["text"],
			async *stream(input) {
				const signal = input.signal;
				const item = { aborted: signal.aborted, sent: true };
				requests.push(item);
				signal.addEventListener(
					"abort",
					() => {
						item.aborted = true;
					},
					{ once: true },
				);
				const text = reply;
				if (dropReplies) {
					if (!signal.aborted)
						await new Promise((resolve) =>
							signal.addEventListener("abort", resolve, { once: true }),
						);
					// 模拟不响应取消或响应很慢的供应商：迟到内容不能重新展示。
					await sleep(40);
					yield {
						type: "text-delta",
						index: 0,
						text: JSON.stringify({ suggestion: "迟到建议" }),
					};
					yield { type: "finish", reason: { kind: "stop" } };
					return;
				}
				yield {
					type: "text-delta",
					index: 0,
					text: JSON.stringify({ suggestion: text }),
				};
				yield { type: "finish", reason: { kind: "stop" } };
			},
		};
	},
});
let persisted;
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
c.provide("sessions", {
	get: (id) => (id === session.id ? session : undefined),
});
c.provide("agents", {
	get: (id) => (id === session.id ? agent : undefined),
	turnBoundaryOf: () => ({ lastTurn: turns, openTurnStartSeq: null }),
});
c.provide("goals", { get: () => undefined });
const config = { enabled: true, setupV1: true };
apply(c, config);
const life = new AbortController();
const frames = [];
const { readable, writable } = new TransformStream();
const writer = writable.getWriter();
const owner = c.extend({
	invocation: {
		peer: { principal: { kind: "owner" } },
		uplink: () => readable,
	},
}).composerQuillNext;
const stream = owner.watch({ sessionId: session.id }, life.signal);
const consume = (async () => {
	for await (const frame of stream) frames.push(frame);
})();
const latest = () => frames.at(-1);
const text = () => latest()?.text ?? null;
async function eligible(value) {
	await writer.write({ eligible: value });
	await settle();
}
const legacy = { options: { name: "dsh-composer-quill" }, disabled: true };
let entries = () => [legacy];
const loader = {
	entries: () => entries(),
};
let loaderFiber;
async function attachLoader() {
	loaderFiber = await c.plugin({
		name: "fixture-loader",
		apply(ctx) {
			ctx.provide("loader", loader);
		},
	});
	await settle();
}
async function notify() {
	c.emit("internal/plugin", {});
	await settle();
}
try {
	addTurn("u1", "a1", "初始问题", "初始回复");
	await eligible(true);
	assert.equal(owner.availability(), "unknown");
	await sleep(650);
	await settle();
	assert.equal(requests.length, 0, "Loader 缺失时 Next 不得请求");
	assert.equal(text(), null, "Loader 缺失时不得展示建议");

	// Loader 服务晚于 Next 启动出现，现有原生生命周期应触发自动恢复。
	await attachLoader();
	await waitFor(
		() => requests.length === 1 && text() === "离线建议",
		"late loader recovery",
	);
	await settle();
	assert.equal(owner.availability(), "clear");
	const firstId = latest().id;
	// 重复 clear 通知和查询不产生重复请求。
	for (let i = 0; i < 4; i++) await notify();
	for (let i = 0; i < 3; i++) assert.equal(owner.availability(), "clear");
	await sleep(600);
	await settle();
	assert.equal(requests.length, 1);
	assert.equal(latest().id, firstId);
	assert.equal(text(), "离线建议");

	// 已展示后确认旧版启用：撤下显示、暂停请求，保留缓存。
	legacy.disabled = false;
	await notify();
	assert.equal(text(), null, "conflict 应立即撤下建议");
	assert.equal(owner.availability(), "conflict");
	await sleep(650);
	await settle();
	assert.equal(requests.length, 1);
	// conflict -> unknown 仍须暂停，不能误恢复。
	legacy.disabled = undefined;
	await notify();
	assert.equal(text(), null, "conflict 转 unknown 不得重新展示");
	assert.equal(owner.availability(), "unknown");
	await sleep(650);
	await settle();
	assert.equal(requests.length, 1);
	// unknown -> clear 恢复同一缓存结果，不重新请求。
	legacy.disabled = true;
	await notify();
	await waitFor(
		() => text() === "离线建议" && latest().id === firstId,
		"cached suggestion restore",
	);
	await sleep(200);
	assert.equal(requests.length, 1);

	// Loader 查询抛错和 disabled 不明确均判未知。
	const clearEntries = () => [legacy];
	entries = () => {
		throw new Error("injected loader fault");
	};
	await notify();
	assert.equal(text(), null, "Loader 抛错应立即撤下建议");
	assert.equal(owner.availability(), "unknown");
	await sleep(650);
	await settle();
	assert.equal(requests.length, 1);
	entries = clearEntries;
	await notify();
	await waitFor(() => text() === "离线建议", "fault recovery");
	await sleep(150);
	assert.equal(requests.length, 1);

	legacy.disabled = null;
	await notify();
	assert.equal(text(), null);
	assert.equal(owner.availability(), "unknown");
	legacy.disabled = true;
	await notify();
	await waitFor(() => text() === "离线建议", "ambiguous disabled recovery");
	await sleep(150);
	assert.equal(requests.length, 1);

	// Loader 服务暂时缺失也暂停，重新出现后恢复。
	await loaderFiber.dispose();
	await settle();
	assert.equal(text(), null, "Loader 卸载应立即暂停");
	assert.equal(owner.availability(), "unknown");
	await sleep(650);
	await settle();
	assert.equal(requests.length, 1);
	await attachLoader();
	await waitFor(() => text() === "离线建议", "loader service return");
	await sleep(150);
	assert.equal(requests.length, 1);

	// 在途任务遇到 unknown：取消一次、迟到结果不可复活、恢复后只启动一次。
	reply = "第一次建议";
	dropReplies = true;
	addTurn("u2", "a2", "第二个问题", "第二个回复");
	await settle();
	await waitFor(() => requests.length === 2, "in-flight request");
	assert.equal(requests[1].aborted, false);
	assert.equal(text(), null);
	entries = () => {
		throw new Error("fault during flight");
	};
	await notify();
	await waitFor(() => requests[1].aborted, "in-flight abort");
	assert.equal(text(), null);
	assert.equal(owner.availability(), "unknown");
	await sleep(650);
	await settle();
	assert.equal(requests.length, 2, "暂停期间不得重复发起请求");
	assert.equal(text(), null, "迟到结果不得重新展示");
	entries = clearEntries;
	dropReplies = false;
	reply = "第二次建议";
	await notify();
	await waitFor(
		() => requests.length === 3 && text() === "第二次建议",
		"single recovery request",
	);
	assert.equal(requests[1].aborted, true);
	assert.equal(requests[2].aborted, false);
	await sleep(600);
	await settle();
	assert.equal(requests.length, 3);
	for (let i = 0; i < 4; i++) await notify();
	assert.equal(owner.availability(), "clear");
	await sleep(300);
	await settle();
	assert.equal(requests.length, 3, "重复通知不得重复请求");
	const secondId = latest().id;

	// 用户主动关闭后，冲突解除不能自动重开。
	config.enabled = false;
	c.emit("loader/volatile-update", []);
	await settle();
	assert.equal(text(), null);
	legacy.disabled = false;
	await notify();
	assert.equal(owner.availability(), "conflict");
	legacy.disabled = true;
	await notify();
	await sleep(650);
	await settle();
	assert.equal(text(), null, "用户关闭后在冲突解除时仍保持关闭");
	assert.equal(requests.length, 3);
	config.enabled = true;
	c.emit("loader/volatile-update", []);
	await settle();
	await waitFor(
		() => text() === "第二次建议" && latest().id === secondId,
		"manual re-enable restore",
	);
	await sleep(150);
	assert.equal(requests.length, 3);

	// 暂停恢复保留建议和统计。
	const before = await owner.manage("inspect");
	entries = () => {
		throw new Error("fault after restore");
	};
	await notify();
	assert.equal(owner.availability(), "unknown");
	entries = clearEntries;
	await notify();
	await sleep(700);
	await settle();
	assert.equal(text(), "第二次建议", "恢复时复用已有建议");
	assert.equal(requests.length, 3);
	const after = await owner.manage("inspect");
	assert.deepEqual(after, before, "暂停恢复不得改动统计");
	assert.equal(owner.availability(), "clear");
	console.log(
		"PASS Q1 loader absence/late start/fault/conflict/unknown/recovery/in-flight/restore/user-off",
	);
} finally {
	life.abort();
	await writer.close().catch(() => {});
	await consume.catch(() => {});
	await c.fiber.dispose();
}
