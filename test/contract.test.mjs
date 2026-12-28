import test from "node:test";
import assert from "node:assert/strict";
import { remoteInfo } from "../src/shared/contract.ts";
test("T18 订阅绑定单会话，禁止上传草稿和额外字段", () => {
	const [watch] = remoteInfo.descriptors;
	assert.equal(watch.mode, "stream");
	assert.equal(watch.namespace, "composerPredictions");
	const request = watch.parameters[0].codec.create(),
		action = watch.uplink.codec.create();
	assert.throws(() => request.parse({ sessionId: "" }));
	assert.throws(() => action.parse({ eligible: true, draft: "不应发送" }));
	assert.throws(() => action.parse({ reject: "1", sessionId: "other" }));
	assert.deepEqual(action.parse({ eligible: false }), { eligible: false });
});
