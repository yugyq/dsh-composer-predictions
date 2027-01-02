import assert from "node:assert/strict";
import test from "node:test";
import { JSDOM } from "jsdom";
import { guideController, guideZh } from "../src/client/guide.ts";
import { Config } from "../src/host/preferences.ts";
import { sharingKeys } from "../src/shared/preferences.ts";

const flush = () => new Promise((resolve) => setImmediate(resolve));
function setup(t, { first = true, writable = true, focused = true } = {}) {
	const dom = new JSDOM("<main></main>", { pretendToBeVisual: true });
	const { window } = dom;
	globalThis.window = window;
	globalThis.document = window.document;
	document.hasFocus = () => focused;
	window.HTMLDialogElement.prototype.showModal = function () {
		this.open = true;
	};
	window.HTMLDialogElement.prototype.close = function () {
		this.open = false;
	};
	let snapshot = {
		// Host 使用 volatile 包装器，配置镜像传给客户端的是普通布尔值。
		value: Object.fromEntries(
			Object.entries(Config({})).map(([k, field]) => [k, field.get()]),
		),
		status: "ready",
		writable,
		revision: 3,
	};
	const listeners = new Set(),
		writes = [];
	let inspections = 0;
	const form = {
		getSnapshot: () => snapshot,
		subscribe(fn) {
			listeners.add(fn);
			return () => listeners.delete(fn);
		},
		async mutate(ops, rev) {
			assert.equal(rev, snapshot.revision);
			const patch = Object.fromEntries(ops.map((op) => [op.path[0], op.value]));
			writes.push(patch);
			change(patch);
			return true;
		},
	};
	function change(patch) {
		snapshot = {
			...snapshot,
			revision: snapshot.revision + 1,
			value: { ...snapshot.value, ...patch },
		};
		for (const notify of listeners) notify();
	}
	const controller = guideController(
		form,
		(k) => guideZh[k],
		async () => {
			inspections++;
			return first;
		},
	);
	t.after(() => {
		controller.dispose();
		assert.equal(listeners.size, 0);
		window.close();
		delete globalThis.window;
		delete globalThis.document;
	});
	return {
		controller,
		writes,
		change,
		inspections: () => inspections,
		focus() {
			focused = true;
			window.dispatchEvent(new window.Event("focus"));
		},
	};
}
const dialog = () => document.querySelector("dialog.qn-guide");
test("首次仅在聚焦时引导，默认不分享，批量保存后不重复打开", async (t) => {
	const app = setup(t, { focused: false });
	await flush();
	assert.equal(app.inspections(), 0);
	app.focus();
	app.focus();
	await flush();
	assert.equal(app.inspections(), 1);
	const d = dialog();
	assert.ok(d.open);
	assert.equal(d.querySelector("select").value, "replies");
	assert.equal(d.querySelectorAll("input").length, 5);
	assert.equal(d.querySelectorAll(":checked[type=checkbox]").length, 0);
	assert.equal(d.querySelector("aside span").textContent, guideZh.sample);
	assert.equal(d.querySelectorAll("footer button").length, 1);
	assert.equal(d.querySelector("details").open, false);
	d.querySelector("summary").click();
	d.querySelector("input").click();
	assert.equal(d.querySelector("summary span").textContent, "1 / 5");
	d.querySelector("footer button:last-child").click();
	await flush();
	assert.equal(dialog(), null);
	assert.deepEqual(app.writes, [
		{
			enabled: true,
			replyOnly: true,
			setupV1: true,
			shareActive: true,
			shareEffect: false,
			shareUsage: false,
			shareTiming: false,
			shareCompatibility: false,
		},
	]);
	app.focus();
	await flush();
	assert.equal(dialog(), null);
	app.controller.show(false);
	assert.ok(dialog().querySelector("input").checked);
	const all = dialog().querySelector(".qn-options>button");
	assert.equal(all.textContent, guideZh.selectAll);
	all.click();
	assert.equal(dialog().querySelector("details").open, false);
	assert.equal(dialog().querySelectorAll("input:checked").length, 5);
	assert.equal(all.textContent, guideZh.deselectAll);
	all.click();
	assert.equal(app.writes.length, 1);
	assert.equal(dialog().querySelector("summary span").textContent, "0 / 5");
	dialog().querySelector("footer button").click();
	await flush();
	assert.ok(sharingKeys.every((k) => app.writes[1][k] === false));
	assert.ok(app.writes[1].enabled && app.writes[1].replyOnly);
});
test("首次 Esc 不启用预测，不保存勾选项；后续关闭不修改设置", async (t) => {
	const app = setup(t);
	await flush();
	dialog().querySelector("input").click();
	dialog().dispatchEvent(new window.Event("cancel", { cancelable: true }));
	await flush();
	assert.equal(app.writes[0].enabled, false);
	assert.ok(sharingKeys.every((k) => app.writes[0][k] === false));
	app.controller.show(false);
	assert.equal(dialog().querySelector("select").value, "off");
	dialog().querySelector("header button").click();
	await flush();
	assert.equal(app.writes.length, 1);
});
test("另一个窗口先完成设置，旧引导立即失效", async (t) => {
	const app = setup(t);
	await flush();
	const stale = dialog().querySelector("footer button:last-child");
	app.change({ setupV1: true });
	stale.click();
	await flush();
	assert.equal(dialog(), null);
	assert.equal(app.writes.length, 0);
});
test("已有使用记录不自动弹出，主动打开保留预测范围", async (t) => {
	const app = setup(t, { first: false });
	await flush();
	assert.equal(dialog(), null);
	app.controller.show(false);
	assert.equal(dialog().querySelector("select").value, "history");
	app.controller.dispose();
	assert.equal(dialog(), null);
	assert.equal(app.writes.length, 0);
});
test("只读配置不弹出也不写入", async (t) => {
	const app = setup(t, { writable: false });
	await flush();
	app.controller.show(true);
	assert.equal(app.inspections(), 0);
	assert.equal(dialog(), null);
	assert.equal(app.writes.length, 0);
});
