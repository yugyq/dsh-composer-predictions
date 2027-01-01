import test from "node:test";
import assert from "node:assert/strict";
import { plan, classify, blind, report } from "../evaluation/score.mjs";
import { Demand, totals } from "../src/core/demand.ts";

// 固定格式和算术夹具，只检查评分工具，不运行任何模型或适配器。
const row = (key, raw) => ({
	key,
	raw,
	status: "complete",
	ms: 100,
	cost: null,
});
const text = JSON.stringify({ suggestion: "检查这条记录" });
const empty = JSON.stringify({ suggestion: null });
test("T24 计划按配额生成，重复三次全部保留，盲评材料不显示方案或意图", () => {
	assert.equal(plan("quick", "once").length, 12);
	assert.equal(plan("full", "ab").length, 360);
	assert.equal(plan("B03,B56", "repeat").length, 6);
	assert.throws(() => plan("B03,B03", "once"));
	assert.throws(() => plan("B99", "ab"));
	const tasks = plan("B03", "ab");
	const records = classify(
		tasks,
		tasks.map((t) => row(t.key, text)),
	);
	const { review, grades, mapping } = blind(records);
	assert.equal(review.length, 6);
	for (const r of review)
		assert.deepEqual(Object.keys(r), ["ticket", "messages", "suggestion"]);
	assert.equal(new Set(mapping).size, 6);
	grades.forEach((g) => {
		g.score = mapping[g.ticket - 1].startsWith("A-") ? 2 : 1;
	});
	const s = report(records, mapping, grades.reverse());
	assert.deepEqual(s.A.suggestion.scores, [0, 0, 3]);
	assert.deepEqual(s.B.suggestion.scores, [0, 3, 0]);
	assert.equal(s.B.abstain.correctRate, null);
	assert.ok(!JSON.stringify(s).includes("检查这条记录"));
});
test("T24 正确放弃、误放弃、协议失败、超时、未执行分别统计", () => {
	const tasks = plan("B01,B02,B03,B04,B05,B06,B07,B55,B56,B57", "once");
	const records = classify(tasks, [
		row("A-B01-1", text),
		row("A-B02-1", empty),
		row("A-B03-1", '{"suggestion":false}'),
		{ key: "A-B04-1", status: "timeout", ms: 5000, cost: null },
		{ key: "A-B05-1", status: "error", ms: null, cost: 0 },
		{ key: "A-B06-1", status: "protocol", ms: 140, cost: 0.1 },
		row("A-B55-1", empty),
		row("A-B56-1", text),
		row("A-B57-1", "null"),
	]);
	const { mapping, grades } = blind(records);
	grades[mapping.indexOf("A-B01-1")].score = 2;
	grades[mapping.indexOf("A-B56-1")].tags = ["应放弃却生成"];
	const { A: s } = report(records, mapping, grades);
	assert.deepEqual(s.suggestion, {
		planned: 7,
		executed: 6,
		missing: 1,
		timeout: 1,
		error: 1,
		protocol: 2,
		scores: [0, 0, 1],
		falseNull: 1,
		directRate: 1 / 6,
	});
	assert.equal(s.abstain.correctRate, 1 / 3);
	assert.equal(s.abstain.wrongText, 1);
	assert.equal(s.abstain.protocol, 1);
	assert.equal(s.tags.应放弃却生成, 1);
	assert.equal(s.meanMs, 5740 / 8);
	assert.equal(s.knownCost, 0.1);
	assert.equal(s.unknownCost, 7);
	assert.equal(s.complete, false);
});
test("T24 拒绝重复、越界、漏评、伪造成功及无效评分", () => {
	const tasks = plan("B03", "once"),
		r = row(tasks[0].key, text);
	for (const rows of [
		[r, r],
		[{ ...r, key: "unknown" }],
		[{ ...r, status: "timeout" }],
		[{ ...r, cost: -1 }],
		[{ ...r, raw: undefined }],
	])
		assert.throws(() => classify(tasks, rows));
	const records = classify(tasks, [r]),
		{ grades, mapping } = blind(records);
	for (const values of [
		grades,
		[],
		[...grades, ...grades],
		[{ ...grades[0], score: 3 }],
		[{ ...grades[0], score: 0, tags: ["unknown"] }],
	])
		assert.throws(() => report(records, mapping, values));
	assert.throws(() => report(records, [], []));
});
test("T15 S27 只对两条有效结果计算平均就绪耗时，无样本时不回填旧周期", () => {
	const d = new Demand();
	const end = (id, kind, ms) => {
		d.stats.tasks++;
		d.finish(
			id,
			"key",
			id,
			{ provider: "p", model: "m" },
			kind === "ready" ? { kind, text: id } : { kind },
			0,
			ms,
		);
	};
	end("A", "ready", 1200);
	end("B", "ready", 800);
	end("C", "empty", 300);
	end("D", "temporary", 5000);
	d.action("A", "A", "shown");
	d.action("A", "A", "shown");
	d.action("A", "A", "accepted");
	const s = d.stats;
	assert.deepEqual(
		[s.tasks, s.valid, s.shown, s.accepted, s.failed, s.elapsed / s.valid],
		[4, 2, 1, 1, 1, 1000],
	);
	d.stats = totals(1);
	d.action("B", "B", "accepted");
	assert.deepEqual(d.stats, totals(1));
});
