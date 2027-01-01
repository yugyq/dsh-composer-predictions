import test from "node:test";
import assert from "node:assert/strict";
import { remoteInfo } from "../src/shared/contract.ts";
import { readFileSync } from "node:fs";
import { bundleKey, configId, legacyName } from "../src/shared/preferences.ts";
import { TYPERT } from "../src/typert.ts";
test("T18 订阅绑定单会话，禁止上传草稿和额外字段", () => {
	const [watch] = remoteInfo.descriptors;
	assert.equal(watch.mode, "stream");
	assert.equal(watch.namespace, "composerQuillNext");
	const request = watch.parameters[0].codec.create(),
		action = watch.uplink.codec.create();
	assert.throws(() => request.parse({ sessionId: "" }));
	assert.throws(() => action.parse({ eligible: true, draft: "不应发送" }));
	assert.throws(() =>
		action.parse({ typing: "a", arrived: true, draft: "不应发送" }),
	);
	assert.throws(() => action.parse({ reject: "1" }));
	assert.deepEqual(action.parse({ eligible: false }), { eligible: false });
});

test("T14/T18 更名后组件、设置和远程服务使用同一身份", () => {
	const pkg = JSON.parse(
		readFileSync(new URL("../package.json", import.meta.url), "utf8"),
	);
	const patch = readFileSync(
		new URL("../cordis.patch.yml", import.meta.url),
		"utf8",
	);
	assert.equal(pkg.name, "dsh-composer-quill-next");
	assert.equal(bundleKey, pkg.name);
	assert.equal(configId, "composer-quill-next");
	assert.equal(TYPERT.package, pkg.name);
	assert.match(
		patch,
		/id: composer-quill-next\s+name: dsh-composer-quill-next\s*$/,
	);
	assert.equal(legacyName, "dsh-composer-quill");
	for (const d of TYPERT.invocations)
		assert.equal(d.namespace, "composerQuillNext");
});
