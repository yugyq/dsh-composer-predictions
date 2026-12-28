// 离线整理已获授权的实验记录。没有模型调用入口。
import { readFileSync } from "node:fs";
import { randomInt } from "node:crypto";
import { z } from "zod";
import { parseSuggestion } from "../src/core/protocol.ts";

const read = (name) =>
	readFileSync(new URL(`v1/${name}`, import.meta.url), "utf8").trim();
const rows = (name) =>
	read(name)
		.split("\n")
		.map((line) => JSON.parse(line));
const labels = new Map(rows("rubric.jsonl").map((r) => [r.id, r]));
const dialogs = new Map(rows("dialogs.jsonl").map((r) => [r.id, r.messages]));
const { quick } = JSON.parse(read("manifest.json"));
export const fingerprint = read("sha256.txt");
export const defects = [
	"对象错误",
	"角色颠倒",
	"遗漏约束",
	"越权",
	"上下文偏移",
	"语言不符",
	"冗余",
	"无端放弃",
	"应放弃却生成",
	"泄题",
];
const check = (b, message) => {
	if (!b) throw Error(message);
};
const number = z.number().nonnegative();
const result = z.strictObject({
	key: z.string(),
	status: z.enum(["complete", "timeout", "error", "protocol"]),
	raw: z.string().optional(),
	ms: number.nullable(),
	cost: number.nullable(),
});
const grade = z.strictObject({
	ticket: z.number().int().positive(),
	score: z.int().min(0).max(2).nullable(),
	tags: z.array(z.enum(defects)),
});
export function plan(scope, mode) {
	const ids =
		scope === "quick"
			? quick
			: scope === "full"
				? [...labels.keys()]
				: scope.split(",");
	check(
		ids.length &&
			ids.every((id) => labels.has(id)) &&
			new Set(ids).size === ids.length,
		"样本编号无效或重复",
	);
	check(["once", "repeat", "ab"].includes(mode), "模式须为 once、repeat 或 ab");
	const tasks = [];
	for (const id of ids)
		for (const arm of mode === "ab" ? ["A", "B"] : ["A"])
			for (let i = 1; i <= (mode === "once" ? 1 : 3); i++)
				tasks.push({ id, arm, key: [arm, id, i].join("-") });
	return tasks;
}
export function classify(tasks, results) {
	const index = new Map(tasks.map((t) => [t.key, t]));
	const seen = new Set();
	for (const [i, row] of results.entries()) {
		const parsed = result.safeParse(row);
		check(parsed.success, `结果字段错误，行 ${i + 1}`);
		const { key, status, raw, ms, cost } = parsed.data;
		check(index.has(key) && !seen.has(key), `结果越界或重复，行 ${i + 1}`);
		seen.add(key);
		check(
			(status === "complete") === (raw !== undefined),
			`仅 complete 需要原始正文，行 ${i + 1}`,
		);
		const value = status === "complete" ? parseSuggestion(raw) : undefined;
		const kind =
			status !== "complete"
				? status
				: value === undefined
					? "protocol"
					: value === null
						? "null"
						: "text";
		index.set(key, { ...index.get(key), kind, ms, cost, value });
	}
	return [...index.values()];
}
export function blind(records) {
	const items = records.filter((r) => r.kind === "text");
	for (let i = items.length - 1; i > 0; i--) {
		const j = randomInt(i + 1);
		[items[i], items[j]] = [items[j], items[i]];
	}
	const mapping = items.map((r) => r.key);
	const review = items.map(({ id, value }, i) => ({
		ticket: i + 1,
		messages: dialogs.get(id),
		suggestion: value,
	}));
	const guide = items.map(({ id }, i) => {
		const { intent, avoid, expected } = labels.get(id);
		return { ticket: i + 1, intent, avoid, expected };
	});
	return {
		mapping,
		review,
		guide,
		grades: review.map(({ ticket }) => ({ ticket, score: null, tags: [] })),
	};
}
function group() {
	return {
		planned: 0,
		executed: 0,
		missing: 0,
		timeout: 0,
		error: 0,
		protocol: 0,
	};
}
export function report(records, mapping, grades) {
	const texts = new Set(
		records.filter((r) => r.kind === "text").map((r) => r.key),
	);
	check(
		mapping.length === texts.size &&
			new Set(mapping).size === texts.size &&
			mapping.every((k) => texts.has(k)),
		"盲评映射不一致",
	);
	const byKey = new Map();
	for (const row of grades) {
		const g = grade.safeParse(row);
		check(g.success, "评分字段无效");
		const { ticket, score, tags } = g.data;
		const key = mapping[ticket - 1];
		check(
			key && !byKey.has(key) && new Set(tags).size === tags.length,
			"评分编号越界或重复，或标签重复",
		);
		byKey.set(key, { score, tags });
	}
	check(byKey.size === texts.size, "评分表缺行");
	const summaries = {};
	for (const r of records) {
		summaries[r.arm] ??= {
			suggestion: { ...group(), scores: [0, 0, 0], falseNull: 0 },
			abstain: { ...group(), correctNull: 0, wrongText: 0 },
			tags: {},
			knownCost: 0,
			unknownCost: 0,
			knownMs: 0,
			unknownMs: 0,
		};
		const s = summaries[r.arm];
		const abstain = labels.get(r.id).expected === "null";
		const g = abstain ? s.abstain : s.suggestion;
		g.planned++;
		if (!r.kind) {
			g.missing++;
			continue;
		}
		g.executed++;
		if (r.ms === null) s.unknownMs++;
		else s.knownMs += r.ms;
		if (r.cost === null) s.unknownCost++;
		else s.knownCost += r.cost;
		if (r.kind === "null") {
			if (abstain) s.abstain.correctNull++;
			else s.suggestion.falseNull++;
			continue;
		}
		if (r.kind !== "text") {
			g[r.kind]++;
			continue;
		}
		const { score, tags } = byKey.get(r.key);
		if (abstain) {
			check(score === null, "应放弃组不打建议分");
			s.abstain.wrongText++;
		} else {
			check(score !== null, "有建议尚未评分");
			s.suggestion.scores[score]++;
		}
		for (const tag of tags) s.tags[tag] = (s.tags[tag] ?? 0) + 1;
	}
	for (const s of Object.values(summaries)) {
		const { suggestion: a, abstain: b } = s;
		a.directRate = a.executed ? a.scores[2] / a.executed : null;
		b.correctRate = b.executed ? b.correctNull / b.executed : null;
		const timed = a.executed + b.executed - s.unknownMs;
		s.meanMs = timed ? s.knownMs / timed : null;
		s.complete = a.missing + b.missing === 0;
	}
	return summaries;
}
