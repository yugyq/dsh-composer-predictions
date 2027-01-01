// 静态界面快照与本地动作记录。没有 Host、模型适配器或运输层。
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { setImmediate as tick } from "node:timers/promises";
const require = createRequire(import.meta.url);
const { JSDOM } = require("jsdom");
const dom = new JSDOM(
	'<main data-composer-card data-composer-session="a"><div id="mount"></div><div data-input-scroll><div tabindex="0" contenteditable="true"></div></div><div data-composer-placeholder></div></main>',
	{ pretendToBeVisual: true },
);
const { window } = dom;
let raf = 0;
const pending = new Map();
Object.assign(globalThis, {
	window,
	document: window.document,
	HTMLElement: window.HTMLElement,
	IS_REACT_ACT_ENVIRONMENT: true,
	requestAnimationFrame: (fn) => {
		pending.set(++raf, fn);
		return raf;
	},
	cancelAnimationFrame: (id) => pending.delete(id),
});
const { act, createElement: h } = require("react");
const { createRoot } = require("react-dom/client");
const root = createRoot(document.getElementById("mount"));
const card = document.querySelector("main"),
	ed = document.querySelector("[contenteditable]"),
	placeholder = document.querySelector("[data-composer-placeholder]");
let client,
	Anchor,
	channel,
	sessionId = "a";
const sent = [],
	insertions = [];
window.__ModuleLoader__ = {
	load({ factory }) {
		client = factory((name) => {
			assert.equal(name, "react");
			return require(name);
		});
	},
};
await import(pathToFileURL(`${process.env.DSH_OFFLINE_BUILD}/dist/client.js`));
const slots = {
	inject: (_, fn) => fn(),
	register(o, component) {
		if (o.name === "conversation.input.overlay") Anchor = component;
		if (o.name !== "conversation.input.placeholder") return () => {};
		assert.equal(o.priority, -100);
		assert.ok(!("order" in o));
		assert.equal(o.select({ sessionId: "different" }), null);
		assert.equal(o.select({ sessionId }), true);
		const el = component(),
			node = document.createElement("span");
		node.dataset.prediction = el.props["data-prediction"];
		node.textContent = el.props.children;
		placeholder.appendChild(node);
		return () => node.remove();
	},
};
const { RemoteStream } = await import("@deepseek-ai/dsh-api-gateway/client");
let supervisor;
const service = {
	watch(req, signal) {
		assert.equal(req.sessionId, sessionId);
		const events = new TransformStream(),
			writer = events.writable.getWriter();
		channel = { signal, writer };
		signal.addEventListener(
			"abort",
			() => {
				void writer.close().catch(() => {});
			},
			{ once: true },
		);
		return {
			send(action) {
				sent.push(action);
			},
			[Symbol.asyncIterator]: () => events.readable[Symbol.asyncIterator](),
		};
	},
};
client.apply({
	slots,
	locale: { bind: () => (key) => key, register: () => () => {} },
	effect: (fn) => fn(),
	get: (key) => (key === "remote:composerQuillNext" ? service : undefined),
	remote: {
		$mount: async () => () => {},
		$stream(opts) {
			supervisor = new RemoteStream(
				{ generation: { getSnapshot: () => 1 } },
				opts,
			);
			return supervisor;
		},
	},
});
const input = {
	phase: "plain",
	draft: "",
	draftRev: 0,
	attachmentIds: [],
	occurrences: [],
	queue: [],
};
let rev = 0;
async function render(id = "a") {
	sessionId = id;
	card.dataset.composerSession = id;
	await act(async () => {
		root.render(
			h(Anchor, {
				sessionId: id,
				useInput: (f) => f(input),
				inputActions: {
					captureInsertion: () => ({ start: 0, end: 0, draftRev: rev }),
					insertText: (t) => {
						insertions.push(t);
						return true;
					},
				},
			}),
		);
		await tick();
	});
}
async function frame(id, text) {
	await act(async () => {
		await channel.writer.write({ id, text });
		await tick();
	});
}
function press(key, opts = {}) {
	const event = new window.KeyboardEvent("keydown", {
		key,
		bubbles: true,
		cancelable: true,
		...opts,
	});
	ed.dispatchEvent(event);
	return event.defaultPrevented;
}
const fire = (type) =>
	ed.dispatchEvent(new window.Event(type, { bubbles: true }));
const visible = (text) => assert.equal(placeholder.textContent, text);
try {
	await render();
	const first = channel;
	const suggestion = "固定的界面样本";
	await frame("id1", suggestion);
	visible(suggestion);
	assert.equal(press("Tab"), false);
	ed.focus();
	assert.equal(press("Enter"), false);
	const type = (inputType) =>
		ed.dispatchEvent(
			new window.InputEvent("beforeinput", {
				inputType,
				bubbles: true,
				data: "不要上传正文",
			}),
		);
	type("insertText"); // 直接恢复缓存不参与
	await frame("pending", null);
	type("insertFromPaste");
	type("insertCompositionText");
	await frame("pending", suggestion);
	type("insertText");
	// 输入法先进入组字状态，建议在组字中途到达。后续输入不能改写第一次的判定。
	await frame("ime", null);
	await act(async () => {
		fire("compositionstart");
	});
	await frame("ime", suggestion);
	type("insertCompositionText");
	await act(async () => {
		fire("compositionend");
	});
	type("insertText");
	await frame("second", null);
	await frame("second", suggestion);
	type("insertText");
	assert.deepEqual(
		sent.filter((a) => "typing" in a),
		[
			{ typing: "pending", arrived: false },
			{ typing: "ime", arrived: false },
			{ typing: "second", arrived: true },
		],
	);
	await act(async () => {
		supervisor.restart();
		await tick();
	});
	assert.ok(first.signal.aborted);
	visible("");
	assert.equal(press("Tab"), false);
	await frame("id1", suggestion);
	visible(suggestion);
	for (const options of [
		{ isComposing: true },
		{ ctrlKey: true },
		{ altKey: true },
		{ shiftKey: true },
		{ repeat: true },
	])
		assert.equal(press("Tab", options), false);
	for (const role of ["menu", "listbox", "dialog"]) {
		const popup = document.createElement("div");
		popup.setAttribute("role", role);
		if (role === "dialog") popup.setAttribute("aria-modal", "true");
		document.body.append(popup);
		assert.equal(press("Tab"), false);
		assert.equal(press("Escape"), false);
		popup.remove();
	}
	ed.setAttribute("aria-expanded", "true");
	assert.equal(press("ArrowRight"), false);
	ed.removeAttribute("aria-expanded");
	ed.textContent = "draft";
	assert.equal(press("Tab"), false);
	ed.textContent = "";
	await act(async () => {
		fire("paste");
		assert.equal(press("Tab"), false);
	});
	visible("");
	await act(async () => {
		for (const fn of pending.values()) fn();
		pending.clear();
	});
	visible(suggestion);
	rev++;
	assert.equal(press("ArrowRight"), false);
	rev--;
	for (const key of ["draft", "attachmentIds", "occurrences"]) {
		const old = input[key];
		input[key] = key === "draft" ? "typed" : ["file"];
		await render();
		visible("");
		assert.equal(press("Tab"), false);
		input[key] = old;
		await render();
		visible(suggestion);
	}
	// 发送中、排队中和刚出队都不能展示或采纳迟到的上一轮快照。
	for (const sending of [true, false]) {
		const old = channel;
		if (sending) {
			input.phase = "sending";
			await render();
			visible("");
			assert.equal(press("Tab"), false);
		}
		input.phase = "plain";
		input.queue = ["queued"];
		await render();
		await frame("late", "迟到的建议");
		visible("");
		assert.equal(press("ArrowRight"), false);
		input.queue = [];
		await render();
		assert.ok(old.signal.aborted);
		visible("");
		assert.equal(press("Tab"), false);
		await frame("id1", suggestion);
		visible(suggestion);
	}
	assert.equal(insertions.length, 0);
	await act(async () => {
		fire("compositionstart");
		assert.equal(press("Tab"), false);
	});
	visible("");
	await act(async () => {
		fire("paste");
		for (const fn of pending.values()) fn();
		pending.clear();
	});
	visible("");
	await act(async () => {
		fire("compositionend");
	});
	visible(suggestion);
	const beforeEscape = sent.length;
	assert.equal(press("Escape"), false);
	visible(suggestion);
	assert.equal(sent.length, beforeEscape);
	const resumed = channel;
	await render("b");
	assert.ok(resumed.signal.aborted);
	visible("");
	await frame("id2", "B");
	visible("B");
	await render();
	await frame("id1", suggestion);
	visible(suggestion);
	await frame("id3", "fresh");
	visible("fresh");
	ed.focus();
	assert.equal(press("ArrowRight"), true);
	assert.deepEqual(insertions, ["fresh"]);
	await frame("id4", "Tab sample");
	assert.equal(press("Tab"), true);
	assert.deepEqual(insertions, ["fresh", "Tab sample"]);
	assert.ok(sent.some((a) => a.shown === "id1"));
	assert.ok(sent.some((a) => a.accepted === "id4"));
	// Host 暂停后发送空快照，客户端必须撤下建议并停止拦截采纳快捷键。
	await frame("pause", "暂停前");
	visible("暂停前");
	ed.focus();
	const sentBeforePause = sent.length,
		insertedBeforePause = insertions.length;
	await frame("", null);
	visible("");
	for (const key of ["Tab", "ArrowRight", "Escape"])
		assert.equal(press(key), false);
	assert.equal(sent.length, sentBeforePause);
	assert.equal(insertions.length, insertedBeforePause);
	// 正常结束限一次，重建后恢复当前状态，不保留旧的可采纳内容。
	const previous = channel;
	await act(async () => {
		await previous.writer.close();
		await tick();
	});
	assert.ok(previous.signal.aborted);
	assert.notEqual(channel, previous);
	visible("");
	await frame("id5", "restored");
	visible("restored");
	const last = channel;
	await act(async () => {
		await last.writer.close();
		await tick();
	});
	assert.equal(channel, last);
	visible("");
	assert.equal(press("Tab"), false);
	for (const action of sent)
		if (!("typing" in action))
			assert.ok(
				Object.keys(action).length === 1 &&
					("eligible" in action || "shown" in action || "accepted" in action),
			);
	console.log(
		"PASS T12/T13/T18 editor guards, cache, Escape passthrough, paused frame, switch and resubscribe",
	);
} finally {
	await act(async () => root.unmount());
	window.close();
}
