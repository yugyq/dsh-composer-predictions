import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import source from "../package.json" with { type: "json" };
import {
	distributionManifest,
	channel,
	marketEntry,
	verifyBundle,
	name,
} from "../scripts/distribution.mjs";

test("distribution separates source, runtime and npm channels", () => {
	const out = distributionManifest({
		...source,
		version: "1.0.0",
		scripts: { prepack: "no" },
		extra: "no",
	});
	assert.equal(source.private, true);
	for (const k of ["private", "scripts", "devDependencies", "extra"])
		assert.ok(!(k in out));
	for (const k of [
		"type",
		"license",
		"files",
		"dsh",
		"dependencies",
		"exports",
		"engines",
	])
		assert.deepEqual(out[k], source[k]);
	assert.equal(out.publishConfig.tag, "latest");
	assert.equal(out.publishConfig.registry, "https://registry.npmjs.org/");
	assert.ok(out.repository.url.includes("yugyq/" + name + ".git"));
	for (const v of ["1.0.0-alpha.2", "1.0.0-rc.1", "1.0.0-beta.3"])
		assert.equal(channel(v), "next");
	for (const v of [
		"latest",
		"v1.0.0",
		"1.0.0-rc",
		"1.0.0-alpha.01",
		"../1.0.0",
	])
		assert.throws(() => channel(v));
	for (const patch of [
		{ private: false },
		{ type: undefined },
		{ name: "dsh-composer-quill" },
		{ dsh: { bundle: { patch: "bad" } } },
	])
		assert.throws(() => distributionManifest({ ...source, ...patch }));
});
test("channel comparison rejects mismatched metadata and changed downloads", async (t) => {
	const dir = await mkdtemp(join(tmpdir(), "quill-dist-"));
	t.after(() => rm(dir, { recursive: true, force: true }));
	const version = "1.0.0",
		file = name + "-" + version + ".tgz",
		digest = createHash("sha256").update("ok").digest("hex");
	const record = {
		version,
		tag: "v" + version,
		name: file,
		npmTag: "latest",
		sha256: digest,
	};
	const copies = ["github", "npm"].map((k) => join(dir, k));
	for (const f of [join(dir, file), ...copies]) await writeFile(f, "ok");
	await writeFile(join(dir, "SHA256SUMS"), digest + "  " + file + "\n");
	const entry = join(dir, "yugyq__" + name + ".yml");
	await writeFile(entry, marketEntry(version));
	await verifyBundle(dir, record, digest, copies);
	for (const patch of [
		{ npmTag: "next" },
		{ version: "1.0.1" },
		{ tag: "v1.0.1" },
		{ name: "other.tgz" },
		{ sha256: "0".repeat(64) },
	])
		await assert.rejects(verifyBundle(dir, { ...record, ...patch }, digest));
	await writeFile(copies[1], "changed");
	await assert.rejects(verifyBundle(dir, record, digest, copies));
	await writeFile(entry, marketEntry("1.0.1"));
	await assert.rejects(verifyBundle(dir, record, digest));
});
