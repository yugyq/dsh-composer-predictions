// 只检查固定材料、划分和正式提示词，不运行模型或对真实会话取材。
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { inputFor } from "./input.mjs";
import { prompt } from "../src/core/prompt.ts";
const read = (file) =>
	readFileSync(new URL(`v1/${file}`, import.meta.url), "utf8").replaceAll(
		"\r\n",
		"\n",
	);
const readRows = (file) =>
	read(file)
		.trimEnd()
		.split("\n")
		.map((line) => JSON.parse(line));
const { quick, quotas, version } = JSON.parse(read("manifest.json"));
const dialogs = readRows("dialogs.jsonl"),
	labels = readRows("rubric.jsonl");
assert.equal(version, "v1");
assert.equal(dialogs.length, 60);
assert.equal(labels.length, 60);
assert.equal(new Set(dialogs.map((r) => r.id)).size, 60);
assert.equal(new Set(dialogs.map((r) => JSON.stringify(r.messages))).size, 60);
assert.equal(new Set(quick).size, quick.length);
assert.ok(quick.length >= 10 && quick.length <= 15);
const counts = {},
	quickCategories = new Set();
for (const [i, row] of dialogs.entries()) {
	const { id, messages } = row;
	assert.equal(id, `B${String(i + 1).padStart(2, "0")}`);
	assert.deepEqual(Object.keys(row).sort(), ["id", "messages"]);
	const label = labels[i];
	assert.equal(label.id, id);
	assert.ok(label.intent.trim() && label.avoid.trim());
	assert.equal(
		label.expected,
		label.category === "应放弃" ? "null" : "suggestion",
	);
	counts[label.category] = (counts[label.category] ?? 0) + 1;
	if (quick.includes(id)) quickCategories.add(label.category);
	assert.ok(messages.length >= 2 && messages.length % 2 === 0);
	if (label.category === "长对话") assert.ok(messages.length >= 10);
	const payload = inputFor(id);
	assert.equal(payload.length, messages.length + 1);
	for (const [j, msg] of messages.entries()) {
		assert.deepEqual(Object.keys(msg).sort(), ["content", "role"]);
		assert.equal(msg.role, j % 2 ? "assistant" : "user");
		assert.ok(msg.content.trim() && !msg.content.includes(prompt));
		assert.deepEqual(payload[j], {
			role: msg.role,
			content: [{ type: "text", text: msg.content }],
		});
	}
	assert.deepEqual(payload.at(-1), {
		role: "user",
		content: [{ type: "text", text: prompt }],
	});
}
assert.deepEqual(counts, quotas);
assert.equal(quickCategories.size, Object.keys(quotas).length);
for (const id of quick) assert.ok(dialogs.some((x) => x.id === id));
assert.equal(labels.filter((l) => l.expected === "null").length, 6);
const hash = createHash("sha256");
for (const name of ["manifest.json", "dialogs.jsonl", "rubric.jsonl"])
	hash.update(read(name));
hash.update(prompt);
const digest = hash.digest("hex");
assert.equal(digest, read("sha256.txt").trim());
console.log(
	"T24 material checked",
	version,
	dialogs.length,
	quick.length,
	quickCategories.size,
	digest,
);
