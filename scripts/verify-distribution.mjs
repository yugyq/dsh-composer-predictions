import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import source from "../package.json" with { type: "json" };
import { target, verifyBundle, distributionManifest } from "./distribution.mjs";
const [dir, commit, run, attempt, sha, ...copies] = process.argv.slice(2);
assert.ok(
	dir && [0, 2].includes(copies.length),
	"Expected directory, commit, run, attempt, sha256 and optionally two downloaded tarballs",
);
assert.match(commit, /^[0-9a-f]{40}$/);
for (const id of [run, attempt]) assert.match(id, /^[1-9]\d*$/);
const record = JSON.parse(await readFile(join(dir, "build.json"), "utf8"));
assert.equal(record.origin, "github-actions");
assert.equal(record.commit, commit);
assert.equal(record.version, target);
assert.equal(record.run, run);
assert.equal(record.attempt, attempt);
await verifyBundle(dir, record, sha, copies);
assert.equal(source.version, target, "Check out the reviewed version");
const raw = execFileSync(
	"tar",
	["-xOf", join(dir, record.name), "package/package.json"],
	{ encoding: "utf8" },
);
assert.deepEqual(JSON.parse(raw), distributionManifest(source));
console.log(
	copies.length
		? "Both downloaded files match the reviewed candidate"
		: "Candidate matches the supplied review record",
	record.name,
	record.npmTag,
);
