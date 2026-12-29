import assert from "node:assert/strict";
import test from "node:test";
import { prompt } from "../src/core/prompt.ts";
import { predict, snapshot } from "../src/host/request.ts";

const text = (text) => ({ type: "text", text });
function fixture() {
	const route = { provider: "configured", model: "chat", temperature: 0.8 };
	const header = {
		config: { provider: "prior", model: "before" },
		tools: [{ name: "historic" }],
	};
	const toolHistory = { tools: header.tools, updates: [] };
	const messages = Object.freeze([
		{ id: "s", role: "system", content: [text("system")] },
		{ id: "d", role: "developer", content: [text("project")] },
		{ id: "old", role: "user", content: [text("summary")] },
		{
			id: "call",
			role: "assistant",
			content: [{ type: "tool-call", id: "c", name: "historic" }],
		},
		{
			id: "result",
			role: "tool",
			content: [text("tool text")],
			source: { toolCallId: "c" },
		},
		{ id: "u", role: "user", content: [text("new")] },
		{
			id: "ans",
			role: "assistant",
			content: [{ type: "reasoning", text: "private" }, text("visible")],
		},
	]);
	const a = {
		model: { current: () => route },
		session: {
			requestHeader: () => header,
			deriveMessages: () => messages,
			toolHistory: () => toolHistory,
		},
	};
	return { a, route, header, messages, toolHistory };
}
test("T06/T08 保留派生消息身份、历史工具关系及角色，主会话不变", () => {
	const { a, route, header, messages, toolHistory } = fixture();
	const prior = structuredClone(messages);
	const data = snapshot(a, new Set(["u", "ans"]));
	assert.equal(data.messages.length, messages.length + 1);
	for (const [i, m] of messages.entries()) assert.equal(data.messages[i], m);
	assert.deepEqual(data.messages.at(-1), {
		role: "user",
		content: [text(prompt)],
	});
	assert.deepEqual(messages, prior);
	assert.equal(data.toolHistory, toolHistory);
	assert.notEqual(data.tools, header.tools);
	assert.deepEqual(data.tools, header.tools);
	route.model = "switched";
	assert.deepEqual(data.route, { provider: "prior", model: "before" });
	assert.deepEqual(Object.keys(data).sort(), [
		"messages",
		"route",
		"toolHistory",
		"tools",
	]);
});
test("T08 忽略待生效选择，仅沿用上次实际配置和推理档位", () => {
	const { a, header } = fixture();
	a.model.current = () => assert.fail();
	header.config.reasoningEffort = "max";
	header.config.temperature = 0.5;
	assert.deepEqual(snapshot(a, new Set(["u"])).route, {
		provider: "prior",
		model: "before",
		reasoningEffort: "max",
	});
	header.config = undefined;
	assert.equal(snapshot(a, new Set(["u"])), undefined);
});
test("T06 仅最新有效交互能满足门槛，工具、摘要、思考及预测指令不算", () => {
	const { a } = fixture();
	for (const id of ["s", "d", "call", "result", "missing"])
		assert.equal(snapshot(a, new Set([id])), undefined);
	for (const id of ["u", "ans"]) assert.ok(snapshot(a, new Set([id])));
	for (const type of ["image", "file", "reasoning", "tool-call", "text"]) {
		a.session.deriveMessages = () => [
			{ role: "user", id: "u", content: [{ type, text: " " }] },
		];
		assert.equal(
			!!snapshot(a, new Set(["u"])),
			type === "image" || type === "file",
		);
	}
});
test("T06/T07 原生派生历史已缩减时只沿用现有投影，容量未知也不自行裁剪", () => {
	const { a, messages } = fixture();
	const latest = new Set(["u", "ans"]);
	const summary = { id: "sum", role: "user", content: [text("summary")] };
	const shorter = Object.freeze([messages[0], summary, ...messages.slice(-2)]);
	const full = Object.freeze([
		...messages.slice(0, -2),
		{ id: "large", role: "user", content: [text("长文本".repeat(10000))] },
		...messages.slice(-2),
	]);
	for (const history of [full, shorter]) {
		a.session.deriveMessages = () => history;
		const projected = snapshot(a, latest).messages;
		assert.deepEqual(projected.slice(0, -1), history);
		assert.deepEqual(projected.at(-1).content, [text(prompt)]);
	}
	a.session.deriveMessages = () => [summary];
	assert.equal(snapshot(a, latest), undefined);
});
test("T20 取材异常不传播原文、路径或凭据", async () => {
	const { a } = fixture(),
		logs = [];
	a.session.deriveMessages = () => {
		throw Error("fixture-secret");
	};
	const ctx = { logger: { warn: (...args) => logs.push(args) } };
	await predict(
		ctx,
		a,
		new AbortController().signal,
		new Set(["u"]),
		() => true,
	);
	assert.deepEqual(logs, [["Prediction request failed"]]);
});
test("T03 取材后失效即结束，不访问调用接口", async () => {
	const { a } = fixture();
	let touched = false;
	const ctx = {
		get llm() {
			touched = true;
			throw Error();
		},
		logger: {
			warn() {
				assert.fail();
			},
		},
	};
	assert.equal(
		await predict(
			ctx,
			a,
			new AbortController().signal,
			new Set(["u"]),
			() => false,
		),
		undefined,
	);
	assert.equal(touched, false);
});
