import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import "./check.mjs";
import { plan, classify, blind, report, fingerprint } from "./score.mjs";

const [, , op, name, scope, mode] = process.argv;
if (!/^[a-z0-9][a-z0-9_-]{0,63}$/i.test(name ?? ""))
	throw Error("请指定本地实验名");
const base = new URL("../.generated/evaluation/", import.meta.url);
const dir = new URL(`${name}/`, base);
const file = (n) => new URL(`${n}.json`, dir);
const save = (n, data) =>
	writeFileSync(file(n), `${JSON.stringify(data, null, 2)}\n`, {
		flag: "wx",
		mode: 0o600,
	});
function load(n) {
	try {
		return JSON.parse(readFileSync(file(n), "utf8"));
	} catch {
		throw Error(`${n}.json 缺失或 JSON 无效`);
	}
}
if (op === "plan") {
	const tasks = plan(scope ?? "quick", mode ?? "once");
	mkdirSync(base, { recursive: true });
	mkdirSync(dir);
	save("plan", {
		scoring: "v2",
		fingerprint,
		scope: scope ?? "quick",
		mode: mode ?? "once",
		tasks,
	});
	save("setup", {
		model: "",
		currency: "",
		A: "",
		...(mode === "ab" ? { B: "" } : {}),
	});
	save("results", []);
	console.log("仅生成计划", name, tasks.length);
} else if (op === "blind" || op === "report") {
	const p = load("plan"),
		setup = load("setup"),
		results = load("results");
	const tasks = plan(p.scope, p.mode);
	// 早期计划未记录评分版本，不能从数据集版本推断复评口径。
	const scoring = p.scoring === undefined ? scope : p.scoring;
	if (op === "report" && scoring !== "v1" && scoring !== "v2")
		throw Error("旧计划请在实验名后明确指定评分版本 v1 或 v2");
	if (op === "report" && scope !== undefined && scope !== scoring)
		throw Error("评分版本与计划不符");
	if (
		![
			fingerprint,
			"476c521c99f6c9ae6c305844728316c1e2dda76455148cfc8d8005437badf264",
		].includes(p.fingerprint) ||
		JSON.stringify(tasks) !== JSON.stringify(p.tasks)
	)
		throw Error("样本或计划已变化");
	const fields =
		p.mode === "ab"
			? ["model", "currency", "A", "B"]
			: ["model", "currency", "A"];
	if (
		Object.keys(setup).length !== fields.length ||
		!fields.every((f) => typeof setup[f] === "string" && setup[f].trim())
	)
		throw Error("请填写 setup 中的模型、币种和方案说明");
	if (!Array.isArray(results) || !results.length)
		throw Error("还没有可评估的记录");
	const digest = (mapping, review, guide) =>
		createHash("sha256")
			.update(JSON.stringify([p, setup, results, mapping, review, guide]))
			.digest("hex");
	const records = classify(tasks, results);
	if (op === "blind") {
		const { mapping, review, guide, grades } = blind(records);
		save("private", { digest: digest(mapping, review, guide), mapping });
		save("review", review);
		save("guide", guide);
		save("grades", grades);
		console.log("已生成盲评材料", review.length);
	} else {
		const { digest: previous, mapping } = load("private");
		if (previous !== digest(mapping, load("review"), load("guide")))
			throw Error("盲评后输入发生变化，请独立建立新实验");
		const summary = report(records, mapping, load("grades"));
		save("summary", {
			scoring,
			fingerprint: p.fingerprint,
			scope: p.scope,
			mode: p.mode,
			setup,
			summary,
		});
		console.log("本地汇总已保存", JSON.stringify(summary, null, 2));
	}
} else
	throw Error(
		"用法：node evaluation/run.mjs plan|blind|report 实验名 [quick|full|编号] [once|repeat|ab]",
	);
