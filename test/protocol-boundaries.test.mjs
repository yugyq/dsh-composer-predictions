import test from "node:test";
import assert from "node:assert/strict";
import { ResponseReader, parseSuggestion } from "../src/core/protocol.ts";
const json = (suggestion) => JSON.stringify({ suggestion });
test("T10 重复键不能覆盖前值，转义后的键名一样也拒绝", () => {
	for (const s of [
		'{"suggestion":null,"suggestion":"go"}',
		'{"suggestion":"a","suggest\\u0069on":null}',
		'{"suggestion":{"x":4},"suggestion":"ok"}',
	])
		assert.equal(parseSuggestion(s), undefined);
	assert.equal(parseSuggestion('{"suggest\\u0069on":"a,b"}'), "a,b");
	for (const s of [
		'a,"suggestion":null',
		"C:\\project\\test",
		"\\n",
		"  中文\t🙂  ",
		"a\u200bb",
		"a\ufe0f",
		"工具 {a,b}",
	])
		assert.equal(parseSuggestion(json(s)), s.trim());
});
test("T10 码点和实际字符，清除首尾空白", () => {
	for (const c of [
		"\r",
		"\n",
		"\u2028",
		"\u2029",
		"\u0085",
		"\u0000",
		"\u2069",
		"\u202d",
		"\udfff",
	])
		assert.equal(parseSuggestion(json(`ab${c}x`)), undefined);
	for (const s of ["\u200d\ufe0f", "\u00ad\u2060", "\u200b  "])
		assert.equal(parseSuggestion(json(s)), undefined);
	const s = "☀️".repeat(120);
	assert.equal(parseSuggestion(json(s)), s.trim());
	assert.equal(parseSuggestion(json(` ${s}`)), s);
});
test("T10 完整结束后不可再出现正文或工具事件", () => {
	const valid = [
		{ type: "reasoning-delta", index: 0, text: "hidden" },
		{ type: "text-delta", index: 1, text: json("answer") },
		{ type: "finish", reason: { kind: "stop" } },
	];
	for (const c of [
		{ type: "text-delta", index: 2, text: " " },
		{ type: "tool-call-delta" },
		{ type: "block-end", block: { type: "tool-call" } },
		{ type: "finish", reason: { kind: "stop" } },
	]) {
		const r = new ResponseReader();
		for (const x of valid) r.push(x);
		assert.equal(r.push(c), false);
		assert.equal(r.result(), undefined);
	}
});
test("T28 结束原因不能被合法正文覆盖", () => {
	for (const kind of [
		"tool-calls",
		"max-tokens",
		"error",
		"aborted",
		"other",
	]) {
		const r = new ResponseReader();
		r.push({ type: "text-delta", index: 0, text: json("ok") });
		r.push({ type: "finish", reason: { kind } });
		assert.equal(r.result(), undefined);
	}
});
test("协议诊断仅按明确结束事件判断截断，拒绝保留首个原因", () => {
	for (const [text, reason, issue, reduced = false] of [
		['{"suggestion":"ok"}', { kind: "max-tokens" }, "truncated"],
		["", { kind: "max-tokens", maxTokens: 256 }, "truncated", true],
		["", { kind: "max-tokens", maxTokens: 4095 }, "truncated", true],
		["", { kind: "max-tokens", maxTokens: 4096 }, "truncated"],
		["", { kind: "tool-calls" }, "tool"],
		["", undefined, "ending"],
		["", { kind: "other" }, "ending"],
		["{", { kind: "stop" }, "json"],
		['{"suggestion":3}', { kind: "stop" }, "json"],
		['{"suggestion":"a","suggestion":"b"}', { kind: "stop" }, "json"],
		[json("x".repeat(241)), { kind: "stop" }, "body"],
		[json("a\nb"), { kind: "stop" }, "body"],
	]) {
		const r = new ResponseReader();
		r.push({ type: "text-delta", index: 0, text });
		if (reason) r.push({ type: "finish", reason });
		assert.equal(r.result(), undefined);
		assert.equal(r.issue, issue);
		assert.equal(r.reduced, reduced);
	}
	const r = new ResponseReader();
	r.push({ type: "tool-call-delta" });
	r.push({ type: "finish", reason: { kind: "max-tokens" } });
	assert.equal(r.issue, "tool");
});

test("可忽略附加元数据，只提取唯一顶层 suggestion", () => {
	for (const raw of [
		'{"suggestion":" 继续 ","confidence":0.9}',
		'{"meta":[{"suggestion":"ignore"}],"suggestion":"继续","other":true}',
		'{"__proto__":{"suggestion":"ignore"},"suggestion":"继续"}',
	])
		assert.equal(parseSuggestion(raw), "继续");
	for (const x of [null, "", " \t ", "\ufeff\t"])
		assert.equal(
			parseSuggestion(JSON.stringify({ suggestion: x, meta: 0 })),
			null,
		);
	for (const raw of [
		"继续",
		'{"suggestion":"继续",}',
		'{"x":{"suggestion":"继续"}}',
		'{"suggestion":"a","meta":1,"suggest\\u0069on":"b"}',
		json("\n继续"),
		json("继续\r"),
		json("\u2028"),
	])
		assert.equal(parseSuggestion(raw), undefined);
});
