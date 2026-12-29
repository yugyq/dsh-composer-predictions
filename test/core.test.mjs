import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { prompt } from "../src/core/prompt.ts";
import { parseSuggestion, ResponseReader } from "../src/core/protocol.ts";
import { Round } from "../src/core/round.ts";

test("T06 第 96 份提示词仅清除段落分隔转义符", () => {
	assert.equal(prompt.split("\n\n").length, 5);
	assert.ok(!prompt.includes("\\"));
	assert.equal(
		createHash("sha256").update(prompt).digest("hex"),
		"9650bc30bd53b3572e970221c1b564f9b153ce0e44f81d61814487adf227605d",
	);
});
const parse = (suggestion) => parseSuggestion(JSON.stringify({ suggestion }));
test("合法 null、单层围栏及首尾空格", () => {
	assert.equal(parse(null), null);
	assert.equal(
		parseSuggestion(
			'~~~json\n{"suggestion":" 保留 "}\n~~~'.replaceAll(
				"~",
				String.fromCharCode(96),
			),
		),
		" 保留 ",
	);
	assert.equal(parse("👩‍💻"), "👩‍💻");
});
test("拒绝错误结构、空白、换行和超长值", () => {
	for (const value of [
		false,
		1,
		"",
		"  ",
		"\u200b",
		"\u202eabc",
		"a\nb",
		"\ud800",
		"🙂".repeat(241),
	])
		assert.equal(parse(value), undefined);
	for (const s of [
		"{}",
		"null",
		'说明{"suggestion":"a"}',
		'{"suggestion":null,"other":0}',
	])
		assert.equal(parseSuggestion(s), undefined);
	assert.equal(parse("🙂".repeat(240)), "🙂".repeat(240));
});
const text = {
	type: "text-delta",
	index: 0,
	text: '{"suggestion":"检查 tool-call"}',
};
const stop = { type: "finish", reason: { kind: "stop" } };
test("T28 原始工具信号独立作废，后续合法正文不可恢复", () => {
	for (const c of [
		{ type: "block-start", blockType: "tool-call" },
		{ type: "block-end", block: { type: "tool-call" } },
		{ type: "tool-call-delta" },
		{ type: "finish", reason: { kind: "tool-calls" } },
	]) {
		const r = new ResponseReader();
		r.push(text);
		assert.equal(r.push(c), false);
		r.push(stop);
		assert.equal(r.result(), undefined);
	}
});
test("完整块替代增量且必须有明确正常结束", () => {
	const r = new ResponseReader();
	r.push(text);
	r.push({
		type: "block-end",
		index: 0,
		block: { type: "text", text: text.text },
	});
	assert.equal(r.result(), undefined);
	r.push(stop);
	assert.equal(r.result(), "检查 tool-call");
	const failed = new ResponseReader();
	failed.push(text);
	failed.push({ type: "finish", reason: { kind: "error" } });
	assert.equal(failed.result(), undefined);
});
test("T02 资格中断后重计 500ms，每轮只启动一次", async (t) => {
	t.mock.timers.enable({ apis: ["setTimeout"] });
	let starts = 0;
	const r = new Round(
		"1",
		() => true,
		async () => {
			starts++;
		},
		() => assert.fail(),
	);
	r.update(false);
	r.update(true);
	t.mock.timers.tick(499);
	r.update(false);
	r.update(true);
	t.mock.timers.tick(499);
	assert.equal(starts, 0);
	r.update(true);
	t.mock.timers.tick(1);
	assert.equal(starts, 1);
	r.update(false);
	r.update(true);
	await Promise.resolve();
	t.mock.timers.tick(500);
	assert.equal(starts, 1);
});
for (const mode of ["cancel", "timeout", "stale", "hidden"]) {
	test("T03/T05 在途任务 " + mode, async (t) => {
		t.mock.timers.enable({ apis: ["setTimeout"] });
		const deferred = Promise.withResolvers();
		let signal,
			published = 0,
			valid = true;
		const r = new Round(
			"2",
			() => valid,
			(s) => {
				signal = s;
				return deferred.promise;
			},
			() => published++,
		);
		r.update(true);
		r.update(false);
		if (mode === "timeout") {
			t.mock.timers.tick(9999);
			assert.equal(signal.aborted, false);
			t.mock.timers.tick(1);
		}
		if (mode === "cancel") r.cancel();
		if (mode === "stale") valid = false;
		deferred.resolve("固定测试文本");
		await Promise.resolve();
		assert.equal(published, mode === "hidden" ? 1 : 0);
		assert.equal(signal.aborted, mode === "timeout" || mode === "cancel");
		assert.equal(r.text, mode === "hidden" ? "固定测试文本" : null);
	});
}
