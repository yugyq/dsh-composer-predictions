// 纯界面夹具。目录只有静态标签，不启动宿主、适配器或模型。

import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { Context } from "@deepseek-ai/cordis";
import * as gateway from "@deepseek-ai/dsh-api-gateway/client";
import { emptyTriggers } from "../src/core/triggers.ts";

const require = createRequire(import.meta.url);
const { JSDOM } = require("jsdom");
const dom = new JSDOM(
	'<section data-plugin-config><main></main></section><div id="parts"><section data-plugin-rows><ul><li data-plugin-row></li></ul></section></div>',
);
const { window } = dom;
Object.assign(globalThis, {
	window,
	document: window.document,
	IS_REACT_ACT_ENVIRONMENT: true,
});
const React = require("react");
const { act, createElement: h } = React;
const { createRoot } = require("react-dom/client");
let client,
	Settings,
	copy,
	language = "zh",
	status = "conflict",
	availabilityMode = "ok",
	accept = true;
window.__ModuleLoader__ = {
	load({ factory }) {
		client = factory((name) => {
			assert.equal(name, "react");
			return React;
		});
	},
};
await import(
	process.env.DSH_OFFLINE_BUILD
		? pathToFileURL(`${process.env.DSH_OFFLINE_BUILD}/dist/client.js`).href
		: "../dist/client.js"
);
const root = createRoot(document.querySelector("main"));
const ctx = new Context();
ctx.provide("typert", {
	remotes: {
		register() {
			return () => {};
		},
	},
});
let delayed;
const commands = [];
ctx.provide("connection", {
	interactions: "none",
	rpc: {
		open() {
			throw Error("no transport");
		},
		async call(_, endpoint, args) {
			if (endpoint === "composerQuillNext/manage") {
				commands.push(args);
				return {
					ok: true,
					value: {
						tasks: 2,
						triggers: {
							...emptyTriggers(),
							reply: {
								...emptyTriggers().reply,
								started: 2,
								calls: 2,
								measured: 1,
								priced: 1,
								cnyNano: 3500000,
								valid: 2,
								shown: 2,
								accepted: 1,
							},
						},
						feedback: { exact: 1, expanded: 0, different: 0, skipped: 0 },
						timing: { early: 1, late: 1, under2: 2, under5: 0, slow: 0 },
						latest: {
							model: "example-model",
							provider: "local",
							result: "timeout",
							elapsed: 10002,
							at: 1700000000000,
						},
						valid: 2,
						shown: 2,
						accepted: 1,
						elapsed: 800,
						failed: 0,
						protocol: 0,
						diagnostics: {
							truncated: 0,
							reduced: 0,
							json: 0,
							body: 0,
							tool: 0,
							ending: 0,
							successOutput: 0,
							failureOutput: 0,
						},
						measured: 0,
						groups: [],
						charges: [],
						read: 0,
						write: 0,
						knownInput: 0,
						knownRead: 0,
						priced: 0,
						complete: 0,
						input: 0,
						output: 0,
						cycle: 0,
						degraded: false,
						blocked: false,
					},
				};
			}
			assert.equal(endpoint, "composerQuillNext/availability");
			if (delayed) {
				const p = delayed;
				delayed = undefined;
				return p.promise;
			}
			if (availabilityMode === "throw") throw Error("availability failure");
			if (availabilityMode === "ok-false") return { ok: false };
			if (availabilityMode === "empty") return undefined;
			if (availabilityMode === "invalid")
				return { ok: true, value: "unexpected" };
			return { ok: true, value: status };
		},
	},
});
await ctx.plugin(gateway);
ctx.provide("sessions", {});
const listeners = new Set();
const sharedForm = {
	getSnapshot: () => form.state,
	subscribe(listener) {
		listeners.add(listener);
		return () => listeners.delete(listener);
	},
	mutate: (...args) => form.mutate(...args),
};
const services = {
	configForms: {
		get(id) {
			assert.equal(id, "composer-quill-next");
			return sharedForm;
		},
	},
	locale: {
		register(_, dict) {
			copy = dict;
			return () => {};
		},
		bind: () => (key) => copy[language][key],
	},
	slots: {
		inject: (_, fn) => fn(),
		register(opts, view) {
			assert.notEqual(opts.name, "plugins.row.config");
			if (opts.name === "plugins.bundle.config") {
				assert.equal(opts.key, "dsh-composer-quill-next");
				Settings = view;
			}
			return () => {};
		},
	},
};
for (const [key, value] of Object.entries(services)) ctx.provide(key, value);

const writes = [];
let form = {
	state: {
		status: "ready",
		revision: 7,
		writable: true,
		value: { enabled: true, setupV1: true, route: "session" },
	},
	async mutate(ops, revision) {
		writes.push({ ops, revision });
		return accept;
	},
};
await ctx.plugin(client);
async function render() {
	await act(async () => {
		root.render(h(Settings, { view: "page" }));
	});
}
const body = () => document.body.textContent;
const select = () => document.querySelector("select");
const input = () => document.querySelector("input");
await render();
// RC1 的插件配置页与原生组件列表是兄弟节点，停用或失败时必须保留恢复入口。
const parts = document.querySelector("#parts");
const row = parts.querySelector("li");
const hideRule = [
	...document.querySelector(".cp-prefs style").sheet.cssRules,
].find((rule) => rule.selectorText?.includes("data-plugin-rows"));
assert.equal(hideRule.style.display, "none");
const hidden = () => parts.matches(hideRule.selectorText);
assert.ok(hidden());
for (const state of ["off", "failed"]) {
	row.dataset.state = state;
	assert.ok(!hidden());
}
delete row.dataset.state;
const second = row.cloneNode();
row.after(second);
assert.ok(!hidden());
second.remove();
assert.ok(hidden());
assert.ok(
	body().includes(copy.zh.conflict) && body().includes(copy.zh.privacy),
);
assert.notEqual(copy.zh.conflict, copy.zh.unknown);
assert.notEqual(copy.en.conflict, copy.en.unknown);
assert.ok(copy.zh.statusUnavailable && copy.en.statusUnavailable);
assert.notEqual(copy.zh.statusUnavailable, copy.zh.conflict);
assert.notEqual(copy.zh.statusUnavailable, copy.zh.unknown);
assert.notEqual(copy.en.statusUnavailable, copy.en.conflict);
assert.notEqual(copy.en.statusUnavailable, copy.en.unknown);
assert.notEqual(copy.zh.statusUnavailable, copy.en.statusUnavailable);
assert.ok(
	body().includes(copy.zh.conflict) && !body().includes(copy.zh.unknown),
);
assert.equal(select(), null);
assert.ok(body().includes(copy.zh.unknownCost));
assert.equal(document.querySelectorAll(".cp-summary").length, 4);
assert.ok(body().includes(copy.zh.sources));
assert.ok(body().includes(copy.zh.calls + " 2"));
assert.ok(body().includes("CNY 0.0035"));
assert.equal(
	document.querySelector(".cp-summary").lastChild.textContent,
	copy.zh.timeout,
);
assert.ok(!body().includes(copy.zh.amount + " " + copy.zh.unknownCost));
assert.ok(body().includes("输出截断 0"));
assert.equal(input().getAttribute("role"), "switch");
assert.equal(input().getAttribute("aria-label"), copy.zh.title);
assert.equal(document.querySelector("details").open, false);
assert.ok(body().includes(copy.zh.cost));
assert.deepEqual(
	[...document.querySelectorAll("kbd")].map((k) => k.textContent),
	["Tab", "→"],
);
assert.equal(document.querySelector(".cp-track span").style.width, "50%");
assert.deepEqual(
	[...document.querySelectorAll(".cp-counts dd")].map((d) => d.textContent),
	["2", "2", "2", "1"],
);
assert.ok(body().includes("400 ms"));
const replyOnly = () => document.querySelectorAll("input")[1];
assert.equal(replyOnly().getAttribute("aria-label"), copy.zh.replyOnly);
assert.equal(replyOnly().checked, false);
await act(async () => replyOnly().click());
assert.deepEqual(writes.pop(), {
	revision: 7,
	ops: [{ op: "set", path: ["replyOnly"], value: true }],
});
assert.ok(body().includes(copy.zh.timeout));
assert.ok(body().includes("local / example-model"));
assert.ok(body().includes("50.0% (1/2)"));
assert.ok(body().includes("2 / 0 / 0"));
status = "clear";
language = "en";
form = {
	...form,
	state: {
		...form.state,
		revision: 8,
		value: {
			enabled: true,
			setupV1: true,
			route: { provider: "p1", model: "gone" },
		},
	},
};
await render();
assert.ok(
	body().includes(copy.en.timeout) &&
		body().includes(copy.en.privacy) &&
		!body().includes(copy.en.conflict),
);
accept = false;
await act(async () => input().click());
assert.deepEqual(writes.pop(), {
	revision: 8,
	ops: [{ op: "set", path: ["enabled"], value: false }],
});
assert.ok(body().includes(copy.en.failure) && input().checked);
assert.ok(body().includes("50.0%"));
const clickLabel = async (label) => {
	await act(async () => {
		[...document.querySelectorAll("button")]
			.find((b) => b.textContent === label)
			.click();
	});
};
window.HTMLDialogElement.prototype.showModal = function () {
	this.open = true;
};
window.HTMLDialogElement.prototype.close = function () {
	this.open = false;
};
await clickLabel(copy.en.guide);
const guide = document.querySelector("dialog.qn-guide");
assert.ok(guide.open);
assert.equal(guide.querySelector("select").value, "history");
assert.equal(guide.querySelectorAll("input:checked").length, 0);
guide.querySelector("summary").click();
guide.querySelector("input").click();
await clickLabel(copy.en.saveGuide);
assert.ok(guide.open);
assert.equal(
	guide.querySelector("[role=alert]").textContent,
	copy.en.guideFailed,
);
assert.equal(writes.pop().revision, 8);
guide.dispatchEvent(new window.Event("cancel", { cancelable: true }));
assert.equal(document.querySelector("dialog"), null);
await clickLabel(copy.en.clear);
assert.equal(document.activeElement.textContent, copy.en.cancel);
assert.equal(
	document.querySelector('[role="alert"]').textContent,
	copy.en.clearNote,
);
await act(async () => {
	document.activeElement.dispatchEvent(
		new window.KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
	);
});
assert.equal(document.activeElement.textContent, copy.en.clear);
await clickLabel(copy.en.clear);
await clickLabel(copy.en.cancel);
assert.equal(commands.length, 1);
await clickLabel(copy.en.clear);
await clickLabel(copy.en.confirm);
await clickLabel(copy.en.reset);
await clickLabel(copy.en.confirm);
assert.equal(commands.length, 3);
form = { ...form, state: { ...form.state, writable: false } };
assert.equal(listeners.size, 2); // 设置页与全局引导各订阅一次
await act(async () => {
	for (const notify of listeners) notify();
});
assert.ok(input().disabled && !select());
assert.ok(
	[...document.querySelectorAll(".cp-actions button")].every((b) => b.disabled),
);
const late = Promise.withResolvers();
delayed = late;
const focus = () =>
	act(async () => {
		window.dispatchEvent(new window.Event("focus"));
		await new Promise((resolve) => setTimeout(resolve, 0));
	});
await focus();
assert.equal(delayed, undefined);
await focus();
await act(async () => {
	late.resolve({ ok: true, value: "conflict" });
});
assert.ok(!body().includes(copy.en.conflict));
language = "zh";
status = "unknown";
form = {
	...form,
	state: {
		...form.state,
		revision: form.state.revision + 1,
	},
};
await render();
assert.ok(
	body().includes(copy.zh.unknown) && !body().includes(copy.zh.conflict),
);
assert.equal(document.querySelector(".cp-notice").textContent, copy.zh.unknown);
const noticeText = () => {
	const statusValues = new Set([
		copy.zh.conflict,
		copy.zh.unknown,
		copy.zh.statusUnavailable,
		copy.en.conflict,
		copy.en.unknown,
		copy.en.statusUnavailable,
	]);
	return (
		[...document.querySelectorAll(".cp-notice")]
			.map((node) => node.textContent)
			.find((text) => statusValues.has(text)) ?? null
	);
};
const writesBeforeQueries = writes.length;
const commandsBeforeQueries = commands.length;
status = "clear";
availabilityMode = "throw";
await focus();
assert.equal(noticeText(), copy.zh.statusUnavailable);
assert.ok(!body().includes(copy.zh.conflict));
assert.ok(!body().includes(copy.zh.unknown));
assert.ok(!body().includes("消息预测已暂停"));
assert.equal(input().checked, true);
assert.equal(writes.length, writesBeforeQueries);
assert.equal(commands.length, commandsBeforeQueries);
for (const mode of ["ok-false", "empty", "invalid"]) {
	availabilityMode = mode;
	await focus();
	assert.equal(noticeText(), copy.zh.statusUnavailable, mode);
}
availabilityMode = "ok";
status = "clear";
await focus();
assert.equal(noticeText(), null);
status = "conflict";
await focus();
assert.equal(noticeText(), copy.zh.conflict);
availabilityMode = "throw";
await focus();
assert.equal(noticeText(), copy.zh.statusUnavailable);
availabilityMode = "ok";
status = "unknown";
await focus();
assert.equal(noticeText(), copy.zh.unknown);
language = "en";
status = "clear";
await render();
availabilityMode = "throw";
await focus();
assert.equal(noticeText(), copy.en.statusUnavailable);
assert.ok(!body().includes(copy.zh.statusUnavailable));
for (const recovery of ["clear", "conflict", "unknown", "clear"]) {
	availabilityMode = "ok";
	status = recovery;
	await focus();
	assert.equal(
		noticeText(),
		recovery === "clear" ? null : copy.en[recovery],
		recovery,
	);
}
await act(async () => root.unmount());
assert.equal(listeners.size, 1);
await ctx.fiber.dispose();
assert.equal(listeners.size, 0);
window.close();
console.log(
	"PASS settings: zh/en, conflict/unknown/query failure, revision, no model catalog, coverage, failed write, read-only",
);
