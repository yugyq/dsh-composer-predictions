// 纯界面状态夹具。直接注入可控的设置页查询结果，不启动宿主、运输层或模型。
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const require = createRequire(import.meta.url);
const { JSDOM } = require("jsdom");
const dom = new JSDOM('<div id="root"></div>');
const { window } = dom;
Object.assign(globalThis, {
	window,
	document: window.document,
	IS_REACT_ACT_ENVIRONMENT: true,
});
const React = require("react");
const { act, createElement: h } = React;
const { createRoot } = require("react-dom/client");
let client;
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

const writes = [];
const form = {
	state: {
		status: "ready",
		revision: 1,
		writable: true,
		value: { enabled: true, setupV1: true },
	},
	getSnapshot() {
		return form.state;
	},
	subscribe() {
		return () => {};
	},
	async mutate() {
		writes.push(1);
		return true;
	},
};

const flush = async () => {
	await act(async () => {
		await Promise.resolve();
		await new Promise((resolve) => setTimeout(resolve, 0));
		await Promise.resolve();
	});
};

let formNode = null;
async function mount(service, lang = "zh") {
	formNode = window.document.createElement("div");
	window.document.body.append(formNode);
	const root = createRoot(formNode);
	const state = {
		service,
		lang,
		copy: null,
		Settings: null,
		manageCalls: [],
		root,
		formNode,
	};
	const ctx = {
		remote: {
			async $mount() {
				return () => {};
			},
		},
		get(name) {
			return name === "remote:composerQuillNext" ? state.service : undefined;
		},
		slots: {
			inject(_, fn) {
				fn();
			},
			register(options, view) {
				if (options.name === "plugins.bundle.config") {
					assert.equal(options.key, "dsh-composer-quill-next");
					state.Settings = view;
				}
				return () => {};
			},
		},
		locale: {
			register(_, copy) {
				state.copy = copy;
				return () => {};
			},
			bind() {
				return (key) => state.copy[state.lang][key];
			},
		},
		effect(fn) {
			return fn();
		},
		configForms: {
			get() {
				return form;
			},
		},
	};
	client.apply(ctx);
	assert.ok(state.Settings);
	await act(async () => {
		root.render(h(state.Settings, { view: "page" }));
	});
	await flush();
	state.text = () => formNode.textContent;
	state.notice = () =>
		formNode.querySelector(".cp-notice")?.textContent ?? null;
	state.trigger = async () => {
		await act(async () => {
			window.dispatchEvent(new window.Event("focus"));
			await new Promise((resolve) => setTimeout(resolve, 0));
		});
		await flush();
	};
	state.rerender = async () => {
		await act(async () => {
			root.render(h(state.Settings, { view: "page" }));
		});
		await flush();
	};
	state.dispose = async () => {
		await act(async () => root.unmount());
		formNode.remove();
	};
	return state;
}

// 服务不可用：无法确认是否暂停，且不能操作开关。
const absent = await mount(undefined);
assert.ok(absent.copy.zh.statusUnavailable);
assert.ok(absent.copy.en.statusUnavailable);
assert.notEqual(absent.copy.zh.statusUnavailable, absent.copy.zh.conflict);
assert.notEqual(absent.copy.zh.statusUnavailable, absent.copy.zh.unknown);
assert.notEqual(absent.copy.en.statusUnavailable, absent.copy.en.conflict);
assert.notEqual(absent.copy.en.statusUnavailable, absent.copy.en.unknown);
assert.equal(absent.notice(), absent.copy.zh.statusUnavailable);
assert.ok(!absent.text().includes(absent.copy.zh.conflict));
assert.ok(!absent.text().includes(absent.copy.zh.unknown));
assert.ok(!absent.text().includes("消息预测已暂停"));
assert.equal(formNode.querySelector("input").checked, true);
assert.equal(writes.length, 0);
absent.lang = "en";
await absent.rerender();
assert.equal(absent.notice(), absent.copy.en.statusUnavailable);
assert.ok(!absent.text().includes(absent.copy.zh.statusUnavailable));
await absent.dispose();

let mode = "throw";
let availabilityCalls = 0;
const manageCalls = [];
const service = {
	manage: async (op) => {
		manageCalls.push(op);
		return { ok: false };
	},
	availability() {
		availabilityCalls++;
		switch (mode) {
			case "throw":
				throw new Error("offline");
			case "reject":
				return Promise.reject(new Error("offline"));
			case "ok-false":
				return { ok: false };
			case "empty":
				return undefined;
			case "no-value":
				return { ok: true };
			case "invalid":
				return { ok: true, value: "unexpected" };
			default:
				return { ok: true, value: mode };
		}
	},
};
const ui = await mount(service);
assert.equal(ui.notice(), ui.copy.zh.statusUnavailable);
assert.ok(!ui.text().includes(ui.copy.zh.conflict));
assert.ok(!ui.text().includes(ui.copy.zh.unknown));
assert.ok(!ui.text().includes("消息预测已暂停"));
assert.equal(formNode.querySelector("input").checked, true);
assert.equal(writes.length, 0);
assert.deepEqual(manageCalls, ["inspect"]);

// 宿主明确三态与查询失败互相切换，查询失败不改开关或调用管理操作。
const writeCount = writes.length;
const manageCount = manageCalls.length;
mode = "clear";
await ui.trigger();
assert.equal(ui.notice(), null);
mode = "unknown";
await ui.trigger();
assert.equal(ui.notice(), ui.copy.zh.unknown);
assert.ok(ui.text().includes("消息预测已暂停"));
mode = "conflict";
await ui.trigger();
assert.equal(ui.notice(), ui.copy.zh.conflict);
for (const failure of [
	"throw",
	"reject",
	"ok-false",
	"empty",
	"no-value",
	"invalid",
]) {
	mode = failure;
	await ui.trigger();
	assert.equal(ui.notice(), ui.copy.zh.statusUnavailable, failure);
	assert.ok(!ui.text().includes(ui.copy.zh.conflict), failure);
	assert.ok(!ui.text().includes(ui.copy.zh.unknown), failure);
	assert.ok(!ui.text().includes("消息预测已暂停"), failure);
	assert.equal(formNode.querySelector("input").checked, true, failure);
}
for (const recovery of ["clear", "conflict", "unknown", "clear"]) {
	mode = recovery;
	await ui.trigger();
	assert.equal(
		ui.notice(),
		recovery === "clear" ? null : ui.copy.zh[recovery],
		recovery,
	);
}
assert.equal(writes.length, writeCount);
assert.equal(manageCalls.length, manageCount);
assert.ok(availabilityCalls > 0);

// 英文文案与中文不混淆。
ui.lang = "en";
await ui.rerender();
mode = "throw";
await ui.trigger();
assert.equal(ui.notice(), ui.copy.en.statusUnavailable);
assert.ok(!ui.text().includes(ui.copy.zh.statusUnavailable));
for (const state of ["clear", "conflict", "unknown", "clear"]) {
	mode = state;
	await ui.trigger();
	assert.equal(
		ui.notice(),
		state === "clear" ? null : ui.copy.en[state],
		state,
	);
}
await ui.dispose();

// 延迟的成功或失败响应不得覆盖较新的查询结果。
let behavior = () => Promise.resolve({ ok: true, value: "clear" });
const raceService = {
	manage: async () => ({ ok: false }),
	availability: () => behavior(),
};
const race = await mount(raceService);
assert.equal(race.notice(), null);
let late = Promise.withResolvers();
behavior = () => late.promise;
await race.trigger();
behavior = () => ({ ok: true, value: "conflict" });
await race.trigger();
assert.equal(race.notice(), race.copy.zh.conflict);
late.resolve({ ok: true, value: "unknown" });
await flush();
assert.equal(race.notice(), race.copy.zh.conflict);

late = Promise.withResolvers();
behavior = () => late.promise;
await race.trigger();
behavior = () => {
	throw new Error("newer failure");
};
await race.trigger();
assert.equal(race.notice(), race.copy.zh.statusUnavailable);
late.resolve({ ok: true, value: "conflict" });
await flush();
assert.equal(race.notice(), race.copy.zh.statusUnavailable);

late = Promise.withResolvers();
behavior = () => late.promise;
await race.trigger();
behavior = () => ({ ok: true, value: "clear" });
await race.trigger();
assert.equal(race.notice(), null);
late.reject(new Error("late failure"));
await flush();
assert.equal(race.notice(), null);
await race.dispose();

window.close();
console.log(
	"PASS settings status: explicit tri-state, unavailable service, failed/invalid query, recovery, en/zh, late responses",
);
