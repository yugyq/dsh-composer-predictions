import test from "node:test";
import assert from "node:assert/strict";
import { Room, subscribe } from "../src/core/room.ts";
import { Round } from "../src/core/round.ts";

test("T18 订阅隔离、采纳及卸载释放", async () => {
	const a = new Room(),
		b = new Room();
	const lifetime = new AbortController();
	const { readable, writable } = new TransformStream();
	const send = writable.getWriter();
	const stream = subscribe(a, readable, lifetime.signal);
	assert.deepEqual((await stream.next()).value, { id: "", text: null });
	assert.equal(b.viewers.size, 0);
	const r = new Round(
		"new",
		() => false,
		async () => assert.fail(),
		a.publish,
	);
	a.replace(r);
	assert.equal((await stream.next()).value.id, "new");
	r.restore("ready");
	await send.write({ eligible: true });
	assert.equal(a.round, r);
	await send.write({ accepted: "new" });
	a.replace();
	assert.equal((await stream.next()).value.id, "");
	const waiting = stream.next();
	a.dispose();
	assert.equal((await waiting).done, true);
	assert.equal(a.viewers.size, 0);
	await send.close();
});
test("下行积压或重订阅时重新检查建议，过期正文不下发", async () => {
	const room = new Room();
	let valid = true;
	const round = new Round(
		"old",
		() => valid,
		async () => assert.fail(),
		room.publish,
	);
	round.restore("旧建议");
	const life = new AbortController();
	const { readable, writable } = new TransformStream();
	const stream = subscribe(room, readable, life.signal);
	await stream.next();
	room.replace(round);
	assert.equal(room.snapshot().text, "旧建议");
	valid = false;
	assert.deepEqual((await stream.next()).value, { id: "", text: null });
	assert.equal(room.snapshot().text, null);
	life.abort();
	await writable.close();
	await stream.return();
});
test("T18 取消唤醒等待中的订阅", async () => {
	const room = new Room(),
		life = new AbortController();
	const { readable, writable } = new TransformStream();
	const stream = subscribe(room, readable, life.signal);
	await stream.next();
	const waiting = stream.next();
	life.abort();
	assert.equal((await waiting).done, true);
	assert.equal(room.viewers.size, 0);
	await writable.close();
});
test("恢复时原生状态不可读，旧预测不再展示且不打断其他会话", () => {
	const room = new Room();
	const round = new Round(
		"old",
		() => {
			throw Error("disposed");
		},
		async () => assert.fail(),
		room.publish,
	);
	round.text = "expired";
	room.replace(round);
	room.setEnabled(false);
	room.setEnabled(true);
	assert.deepEqual(room.snapshot(), { id: "", text: null });
});
test("T18 双窗口同步，慢窗口只收到最新状态，旧采纳不影响新轮次", async () => {
	const room = new Room();
	const windows = await Promise.all(
		[1, 2].map(async () => {
			const { readable, writable } = new TransformStream();
			const stream = subscribe(room, readable, new AbortController().signal);
			await stream.next();
			return { stream, writer: writable.getWriter() };
		}),
	);
	const [a, b] = windows;
	const publish = (id) => {
		const r = new Round(
			id,
			() => true,
			async () => assert.fail(),
			room.publish,
		);
		r.text = id;
		room.replace(r);
	};
	publish("one");
	assert.equal((await a.stream.next()).value.text, "one");
	room.replace();
	assert.equal((await b.stream.next()).value.text, null);
	publish("two");
	await b.writer.write({ accepted: "one" });
	await b.writer.write({ eligible: false });
	for (const w of windows)
		assert.equal((await w.stream.next()).value.text, "two");
	room.dispose();
	for (const w of windows) {
		await w.writer.close();
		assert.ok((await w.stream.next()).done);
	}
	assert.equal(room.viewers.size, 0);
});
test("T02 合格窗口交接时不重置 500ms，全部离开才重新计时", async (t) => {
	t.mock.timers.enable({ apis: ["setTimeout"] });
	const room = new Room();
	let starts = 0;
	const add = () => {
		const v = {
			eligible: false,
			post() {},
			close() {
				room.viewers.delete(v);
			},
		};
		room.viewers.add(v);
		return v;
	};
	const a = add(),
		b = add();
	const change = (v, eligible) => {
		v.eligible = eligible;
		room.update();
	};
	room.replace(
		new Round(
			"r",
			() => true,
			async () => {
				starts++;
				return null;
			},
			room.publish,
		),
	);
	change(a, true);
	t.mock.timers.tick(300);
	change(a, false);
	t.mock.timers.tick(800);
	assert.equal(starts, 0);
	change(b, true);
	t.mock.timers.tick(300);
	change(a, true);
	change(b, false);
	t.mock.timers.tick(199);
	assert.equal(starts, 0);
	t.mock.timers.tick(1);
	assert.equal(starts, 1);
	change(b, true);
	t.mock.timers.tick(501);
	assert.equal(starts, 1);
	room.dispose();
});
test("T03/T17 在途任务关闭再开启，晚到结果不可复活", async () => {
	const room = new Room();
	const completion = Promise.withResolvers();
	let signal;
	room.viewers.add({ eligible: true, post() {}, close() {} });
	room.replace(
		new Round(
			"late",
			() => true,
			(s) => {
				signal = s;
				return completion.promise;
			},
			room.publish,
		),
	);
	assert.ok(!signal.aborted);
	room.setEnabled(false);
	room.setEnabled(true);
	assert.ok(signal.aborted);
	completion.resolve("late");
	await completion.promise;
	assert.deepEqual(room.snapshot(), { id: "", text: null });
	room.dispose();
});
test("T17 已完成预测关闭再开可恢复，轮次失效后不可恢复", () => {
	const room = new Room();
	let current = true;
	const round = new Round(
		"keep",
		() => current,
		async () => assert.fail(),
		room.publish,
	);
	round.text = "fixture";
	room.replace(round);
	room.setEnabled(false);
	assert.equal(room.snapshot().text, null);
	room.setEnabled(true);
	assert.equal(room.snapshot().text, "fixture");
	room.setEnabled(false);
	current = false;
	room.setEnabled(true);
	assert.equal(room.snapshot().text, null);
	room.dispose();
});

test("最后一个订阅离开后任务取消，再通知宿主回收空房间", async () => {
	const r = new Room();
	const life = new AbortController();
	const { readable, writable } = new TransformStream();
	const down = subscribe(r, readable, life.signal);
	await down.next();
	const writer = writable.getWriter();
	await writer.write({ eligible: true });
	const pending = Promise.withResolvers();
	const task = new Round(
		"busy",
		() => true,
		() => pending.promise,
		r.publish,
	);
	r.replace(task);
	const seen = [];
	r.onEmpty = () => seen.push(!!r.round?.running);
	life.abort();
	assert.deepEqual(seen, [true]);
	r.replace();
	pending.resolve("stale");
	await pending.promise;
	assert.deepEqual(seen, [true, false]);
	assert.equal(r.snapshot().text, null);
	await writer.close();
	await down.return();
});
