// 开发目录可能已链接到正在运行的 DSH。只向新建的检查目录写产物。
import {
	mkdtemp,
	mkdir,
	readFile,
	copyFile,
	cp,
	readdir,
	writeFile,
} from "node:fs/promises";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import {
	distributionManifest,
	marketEntry,
	target,
	verifyBundle,
} from "./distribution.mjs";
const root = fileURLToPath(new URL("../", import.meta.url));
const candidate = process.argv.includes("--candidate");
const rehearsal = process.argv.includes("--rehearse-v1");
assert.ok(
	!(candidate && rehearsal),
	"A rehearsal cannot produce a CI candidate",
);
const ui = rehearsal || candidate || process.argv.includes("--ui");
function git(...args) {
	const result = spawnSync("git", args, { cwd: root, encoding: "utf8" });
	assert.equal(result.status, 0, result.stderr);
	return result.stdout.trim();
}
const commit = candidate ? git("rev-parse", "HEAD") : undefined;
if (candidate) {
	assert.equal(git("status", "--porcelain"), "", "Dirty worktree");
	assert.equal(git("rev-parse", "refs/heads/rewrite"), commit);
	if (process.env.GITHUB_ACTIONS) {
		assert.equal(process.env.GITHUB_EVENT_NAME, "push");
		assert.equal(process.env.GITHUB_REF, "refs/heads/rewrite");
		assert.equal(process.env.GITHUB_SHA, commit);
	}
}
const hash = async (p) =>
	createHash("sha256")
		.update(await readFile(p))
		.digest("hex");
const live = async () => {
	// 新检出时尚无 dist。检查前后都必须保持缺失，不能为测试创建它。
	const files = await readdir(join(root, "dist")).catch((error) => {
		if (error.code !== "ENOENT") throw error;
		return null;
	});
	if (!files) return null;
	return Promise.all(
		files.sort().map(async (x) => [x, await hash(join(root, "dist", x))]),
	);
};
const before = await live();
const base = join(root, ".generated");
await mkdir(base, { recursive: true });
const work = await mkdtemp(join(base, "offline-"));
const stage = join(work, "package");
console.log(work);
const run = (file, args = [], cwd = root, build = stage) => {
	const result = spawnSync(process.execPath, [file, ...args], {
		cwd,
		stdio: "inherit",
		timeout: 120000,
		env: { ...process.env, DSH_OFFLINE_BUILD: build },
	});
	if (result.error) throw result.error;
	assert.equal(result.status, 0, file);
};
try {
	await mkdir(stage);
	for (const name of [
		"package.json",
		"cordis.patch.yml",
		"README.md",
		"README.zh.md",
		"LICENSE",
	])
		await copyFile(join(root, name), join(stage, name));
	await cp(join(root, "locale"), join(stage, "locale"), { recursive: true });
	const sources = [
		"src",
		"scripts",
		"integration",
		"test",
		...(await readdir(join(root, "evaluation")))
			.filter((x) => x.endsWith(".mjs"))
			.map((x) => "evaluation/" + x),
		"locale",
		"package.json",
		"tsconfig.json",
	];
	for (const op of ["format", "lint"])
		run("node_modules/@biomejs/biome/bin/biome", [op, ...sources]);
	run("node_modules/typescript/bin/tsc", ["--noEmit"]);
	run("--test", [
		...(candidate
			? ["--experimental-test-coverage", "--test-coverage-include=src/**"]
			: []),
		"test/*.test.mjs",
	]);
	run("scripts/build.mjs");
	run("evaluation/check.mjs");
	const manifest = join(stage, "package.json");
	const source = JSON.parse(await readFile(manifest, "utf8"));
	const dual = rehearsal || source.version === target;
	const p = dual
		? distributionManifest({ ...source, version: target })
		: source;
	if (dual) await writeFile(manifest, JSON.stringify(p, null, 2) + "\n");
	assert.equal(p.name, "dsh-composer-quill-next");
	assert.equal(source.private, true);
	assert.equal(p.license, "MIT");
	assert.match(await readFile(join(stage, "LICENSE"), "utf8"), /MIT License/);
	for (const target of Object.values(p.exports)) {
		if (!target.includes("*")) await readFile(resolve(stage, target));
	}
	const cli =
		process.env.NPM_CLI_JS ??
		resolve(process.execPath, "../node_modules/npm/bin/npm-cli.js");
	run(
		cli,
		[
			"pack",
			"--offline",
			"--ignore-scripts",
			"--no-audit",
			"--no-fund",
			"--cache",
			join(work, "npm-cache"),
			"--pack-destination",
			work,
		],
		stage,
	);
	const tarball = join(work, `${p.name}-${p.version}.tgz`);
	const tar = spawnSync("tar", ["-tf", tarball], { encoding: "utf8" });
	assert.equal(tar.status, 0, tar.stderr);
	const files = tar.stdout.trim().split(/\r?\n/).sort();
	assert.deepEqual(
		files,
		[
			"README.md",
			"README.zh.md",
			"LICENSE",
			"cordis.patch.yml",
			"dist/client.js",
			"dist/index.js",
			"dist/typert.js",
			"locale/en.json",
			"locale/zh.json",
			"package.json",
		]
			.map((x) => `package/${x}`)
			.sort(),
	);
	for (const path of files) {
		const result = spawnSync("tar", ["-xOf", tarball, path]);
		assert.equal(result.status, 0);
		assert.ok(result.stdout.equals(await readFile(join(work, path))), path);
	}
	// 只从已检查文件清单和内容的同一份安装包取出测试文件。
	const digest = await hash(tarball);
	const unpack = join(work, "unpack");
	await mkdir(unpack);
	const extraction = spawnSync("tar", ["-xf", tarball, "-C", unpack]);
	assert.equal(extraction.status, 0, extraction.stderr?.toString());
	// DSH 用 zh 查找插件元数据，仅将文档 lang 设为 zh-CN。
	for (const [language, title] of [
		["zh", "Quill Next · 续笔"],
		["en", "Quill Next"],
	]) {
		const { meta } = JSON.parse(
			await readFile(
				join(unpack, "package/locale", language + ".json"),
				"utf8",
			),
		);
		assert.equal(meta.title, title);
		assert.ok(meta.description.trim());
		if (language === "zh") assert.match(meta.description, /[\p{Script=Han}]/u);
	}
	const suites = [
		"offline-host",
		"offline-legacy",
		"offline-recovery",
		"offline-channel",
	];
	if (ui) suites.push("settings", "settings-status", "offline-editor");
	for (const suite of suites)
		run("integration/" + suite + ".mjs", [], root, join(unpack, "package"));
	assert.deepEqual(
		JSON.parse(await readFile(join(unpack, "package/package.json"), "utf8")),
		p,
	);
	assert.equal(await hash(tarball), digest);
	console.log("Package verified", files.length, digest);
	if (candidate) {
		assert.equal(git("status", "--porcelain"), "", "Build modified sources");
		assert.equal(git("rev-parse", "HEAD"), commit);
	}
	if (candidate || rehearsal) {
		const name = p.name + "-" + p.version + ".tgz";
		const tag = "v" + p.version;
		if (candidate)
			assert.equal(git("tag", "--list", tag), "", "Existing version tag");
		const out = rehearsal
			? join(work, "delivery")
			: join(base, "candidate", commit);
		if (candidate) await mkdir(join(base, "candidate"), { recursive: true });
		await mkdir(out);
		await copyFile(tarball, join(out, name));
		assert.equal(await hash(join(out, name)), digest);
		await writeFile(join(out, "SHA256SUMS"), digest + "  " + name + "\n");
		const record = {
			commit: commit ?? git("rev-parse", "HEAD"),
			version: p.version,
			npmTag: dual ? p.publishConfig.tag : null,
			tag,
			name,
			sha256: digest,
			node: process.version,
			run: process.env.GITHUB_RUN_ID ?? null,
			attempt: process.env.GITHUB_RUN_ATTEMPT ?? null,
			origin:
				candidate && process.env.GITHUB_ACTIONS
					? "github-actions"
					: "local-rehearsal",
		};
		await writeFile(
			join(out, "build.json"),
			JSON.stringify(record, null, 2) + "\n",
		);
		if (dual) {
			await writeFile(
				join(out, "yugyq__" + p.name + ".yml"),
				marketEntry(p.version),
			);
			await verifyBundle(out, record, digest);
		}
		console.log("Verified bundle", out);
	}
} finally {
	assert.deepEqual(await live(), before, "Active dist changed");
	console.log("Active dist unchanged");
}
