import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const name = "dsh-composer-quill-next";
export const repo = "https://github.com/yugyq/" + name;
// Only this exact source version is eligible for dual distribution.
export const target = "1.1.0";
export function channel(version) {
	assert.match(
		version,
		/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-(?:alpha|beta|rc)\.(?:0|[1-9]\d*))?$/,
	);
	return version.includes("-") ? "next" : "latest";
}
export function distributionManifest(source) {
	assert.equal(source.private, true);
	assert.equal(source.name, name);
	assert.equal(source.license, "MIT");
	assert.equal(source.type, "module");
	assert.equal(source.dsh.bundle.patch, "./cordis.patch.yml");
	const {
		version,
		license,
		engines,
		exports: entry,
		files,
		dsh,
		dependencies,
	} = source;
	return {
		name,
		type: source.type,
		version,
		license,
		description:
			"Quill Next · 续笔 — Next-message suggestions for the DeepSeek Harness composer",
		repository: { type: "git", url: "git+" + repo + ".git" },
		homepage: repo + "#readme",
		bugs: { url: repo + "/issues" },
		keywords: [
			"deepseek-harness",
			"dsh",
			"dsh-plugin",
			"composer",
			"ghost-text",
			"next-message-prediction",
		],
		engines,
		exports: entry,
		files,
		dsh,
		dependencies,
		publishConfig: {
			registry: "https://registry.npmjs.org/",
			access: "public",
			tag: channel(version),
		},
	};
}
export function marketEntry(version) {
	channel(version);
	return `url: ${repo}
name: yugyq/${name}
category: ui
description:
  en: 'Quill Next suggests one follow-up in the empty DSH composer. Tab fills the draft without sending. Automatic predictions are on by default and can send context to the model provider and incur charges. Disable legacy Quill first.'
  zh: '续笔 Next 在 DSH 空输入框中建议下一条消息，按 Tab 填入草稿，不自动发送。默认开启自动预测，可能向模型供应商发送上下文并产生费用。请先停用旧版续笔。'
tarball: ${repo}/releases/download/v${version}/${name}-${version}.tgz
`;
}

export async function verifyBundle(dir, record, expectedDigest, copies = []) {
	const { version, tag, sha256 } = record;
	assert.equal(record.name, `${name}-${version}.tgz`);
	assert.equal(tag, "v" + version);
	assert.equal(record.npmTag, channel(version));
	assert.match(expectedDigest, /^[a-f0-9]{64}$/);
	assert.equal(sha256, expectedDigest);
	assert.equal(
		await readFile(join(dir, "SHA256SUMS"), "utf8"),
		sha256 + "  " + record.name + "\n",
	);
	assert.equal(
		await readFile(join(dir, "yugyq__" + name + ".yml"), "utf8"),
		marketEntry(version),
	);
	for (const path of [join(dir, record.name), ...copies]) {
		const actual = createHash("sha256")
			.update(await readFile(path))
			.digest("hex");
		assert.equal(actual, expectedDigest, path);
	}
}
