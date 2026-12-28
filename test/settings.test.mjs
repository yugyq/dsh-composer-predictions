import test from "node:test";
import assert from "node:assert/strict";
import { Config, preferences, legacyState } from "../src/host/preferences.ts";
import { selectRoute, validRoute } from "../src/shared/preferences.ts";
import { Room } from "../src/core/room.ts";
import { Round } from "../src/core/round.ts";

test("T14/T16 原生热配置默认开启，独立模型快照不携带其他字段", () => {
	assert.deepEqual(preferences(Config({})), { enabled: true });
	const route = { provider: "p", model: "m" };
	const opt = Config({ enabled: false, route });
	assert.deepEqual(preferences(opt), { enabled: false, route });
	assert.equal(validRoute({ ...route, provider: " " }), false);
	assert.deepEqual(selectRoute({ ...route, extra: 1 }), {
		op: "set",
		path: ["route"],
		value: route,
	});
	assert.deepEqual(selectRoute(), { op: "unset", path: ["route"] });
	const current = preferences({ route });
	route.model = "new";
	assert.equal(current.route.model, "m");
	assert.throws(() => Config({ route: { provider: "p" } }));
});
test("T22 精确匹配旧版，禁用和未知状态不误判", () => {
	const entry = { options: { name: "dsh-composer-quill" }, disabled: false };
	assert.equal(legacyState(undefined), "unknown");
	assert.equal(legacyState([entry]), "conflict");
	assert.equal(legacyState([{ ...entry, disabled: true }]), "clear");
	assert.equal(
		legacyState([
			{ options: { name: "dsh-composer-quill-test" }, disabled: false },
		]),
		"clear",
	);
});
test("T17 暂停保留有效结果，恢复前校验", () => {
	const room = new Room();
	let valid = true;
	const r = new Round(
		"r",
		() => valid,
		async () => assert.fail(),
		room.publish,
	);
	r.text = "cached";
	room.replace(r);
	room.setEnabled(false);
	assert.equal(room.snapshot().text, null);
	room.setEnabled(true);
	assert.equal(room.snapshot().text, "cached");
	room.setEnabled(false);
	valid = false;
	room.setEnabled(true);
	assert.equal(room.snapshot().text, null);
});
test("T17 关闭取消执行中的任务，重开不重复启动", async () => {
	const room = new Room();
	let count = 0,
		signal;
	const deferred = Promise.withResolvers();
	room.viewers.add({ eligible: true, post() {}, close() {} });
	room.replace(
		new Round(
			"r",
			() => true,
			(s) => {
				signal = s;
				count++;
				return deferred.promise;
			},
			room.publish,
		),
	);
	room.setEnabled(false);
	assert.ok(signal.aborted);
	room.setEnabled(true);
	deferred.resolve("late");
	await Promise.resolve();
	assert.equal(room.snapshot().text, null);
	assert.equal(count, 1);
});
test("T17 关闭取消计时，保留未启动等待", (t) => {
	t.mock.timers.enable({ apis: ["setTimeout"] });
	const room = new Room();
	let count = 0;
	room.replace(
		new Round(
			"r",
			() => true,
			async () => {
				count++;
			},
			room.publish,
		),
	);
	room.viewers.add({ eligible: true, post() {}, close() {} });
	room.update();
	t.mock.timers.tick(300);
	room.setEnabled(false);
	t.mock.timers.tick(1000);
	assert.equal(count, 0);
	room.setEnabled(true);
	t.mock.timers.tick(499);
	assert.equal(count, 0);
	t.mock.timers.tick(1);
	assert.equal(count, 1);
});
