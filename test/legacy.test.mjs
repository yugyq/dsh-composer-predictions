import assert from "node:assert/strict";
import test from "node:test";
import { checkLegacy, legacyState } from "../src/host/preferences.ts";
import { legacyName } from "../src/shared/preferences.ts";

const entry = (disabled, name = legacyName) => ({
	options: { name },
	disabled,
});
const host = (loader) => ({
	get: (name) => (name === "loader" ? loader : undefined),
});

test("Q1 正常枚举、旧版明确禁用或不存在时为 clear", () => {
	assert.equal(legacyState([]), "clear");
	assert.equal(legacyState([entry(true)]), "clear");
	assert.equal(legacyState([entry(false, "dsh-composer-quill-test")]), "clear");
	assert.equal(
		legacyState([entry(true), entry(true, "another-plugin")]),
		"clear",
	);
	assert.equal(checkLegacy(host({ entries: () => [] })), "clear");
	assert.equal(checkLegacy(host({ entries: () => [entry(true)] })), "clear");
});

test("Q1 明确启用旧版为 conflict，且优先于其他条目的不明确状态", () => {
	assert.equal(legacyState([entry(false)]), "conflict");
	assert.equal(legacyState([entry(undefined), entry(false)]), "conflict");
	assert.equal(legacyState([entry(true), entry(false)]), "conflict");
	assert.equal(legacyState([entry(false), entry(true)]), "conflict");
	assert.equal(
		checkLegacy(host({ entries: () => [entry(false)] })),
		"conflict",
	);
});

test("Q1 Loader 缺失、查询失败或结果不可遍历时为 unknown", () => {
	assert.equal(legacyState(undefined), "unknown");
	assert.equal(legacyState(null), "unknown");
	assert.equal(legacyState({}), "unknown");
	assert.equal(legacyState(42), "unknown");
	assert.equal(legacyState("entries"), "unknown");
	assert.equal(checkLegacy(host(undefined)), "unknown");
	assert.equal(checkLegacy(host(null)), "unknown");
	assert.equal(checkLegacy(host({})), "unknown");
	assert.equal(checkLegacy(host({ entries: "not a function" })), "unknown");
	assert.equal(
		checkLegacy(
			host({
				entries: () => {
					throw new Error("loader fault");
				},
			}),
		),
		"unknown",
	);
	assert.equal(checkLegacy(host({ entries: () => undefined })), "unknown");
	assert.equal(checkLegacy(host({ entries: () => null })), "unknown");
	assert.equal(checkLegacy(host({ entries: () => 42 })), "unknown");
	assert.equal(checkLegacy(host({ entries: () => ({}) })), "unknown");
	assert.equal(
		checkLegacy(
			host({
				get: () => {
					throw new Error("context fault");
				},
			}),
		),
		"unknown",
	);
});

test("Q1 条目结构异常、disabled 不明确或 getter 抛错时为 unknown", () => {
	assert.equal(legacyState([null]), "unknown");
	assert.equal(legacyState([{}]), "unknown");
	assert.equal(legacyState([{ options: null }]), "unknown");
	assert.equal(legacyState([{ options: {} }]), "unknown");
	assert.equal(legacyState([{ options: { name: legacyName } }]), "unknown");
	for (const disabled of [undefined, null, 0, 1, "false", {}, []])
		assert.equal(legacyState([entry(disabled)]), "unknown");
	assert.equal(
		legacyState([
			{
				options: { name: legacyName },
				get disabled() {
					throw new Error("getter fault");
				},
			},
		]),
		"unknown",
	);
	assert.equal(
		legacyState([
			{
				options: { name: legacyName },
				get disabled() {
					return undefined;
				},
			},
		]),
		"unknown",
	);
});

test("Q1 遍历中断时 unknown，已确认启用仍为 conflict", () => {
	function* broken() {
		yield entry(true);
		throw new Error("enumeration fault");
	}
	function* confirmed() {
		yield entry(false);
		throw new Error("enumeration fault");
	}
	assert.equal(legacyState(broken()), "unknown");
	assert.equal(legacyState(confirmed()), "conflict");
	assert.equal(checkLegacy(host({ entries: broken })), "unknown");
});

test("Q1 多个旧版条目：任一行不明确为 unknown，其余明确禁用仍为 clear", () => {
	assert.equal(legacyState([entry(true), entry(true)]), "clear");
	assert.equal(legacyState([entry(true), entry(undefined)]), "unknown");
	assert.equal(legacyState([entry(undefined), entry(true)]), "unknown");
	assert.equal(legacyState([entry(undefined), entry(null)]), "unknown");
	assert.equal(
		legacyState([entry(true), entry(false), entry(undefined)]),
		"conflict",
	);
});

const legacyWith = (descriptor) => {
	const options = {};
	if (descriptor.name !== undefined) {
		Object.defineProperty(options, "name", descriptor.name);
	}
	const entry = {};
	if (descriptor.optionsGetter) {
		Object.defineProperty(entry, "options", {
			get() {
				return descriptor.optionsGetter();
			},
		});
	} else {
		entry.options = options;
	}
	if (descriptor.disabledGetter) {
		Object.defineProperty(entry, "disabled", {
			get: descriptor.disabledGetter,
		});
	} else {
		entry.disabled = descriptor.disabled;
	}
	return entry;
};

test("Q1 单条异常出现在明确启用之前或之后都不影响 conflict 优先", () => {
	const abnormal = [
		null,
		{},
		{ options: null },
		{ options: {} },
		legacyWith({
			optionsGetter() {
				throw new Error("options getter fault");
			},
		}),
		legacyWith({
			name: {
				get() {
					throw new Error("name getter fault");
				},
			},
		}),
		legacyWith({
			name: { value: "" },
			disabled: true,
		}),
		legacyWith({
			name: { value: " \t\n" },
			disabled: true,
		}),
		legacyWith({
			name: { value: legacyName },
			disabledGetter() {
				throw new Error("disabled getter fault");
			},
		}),
	];
	for (const bad of abnormal) {
		assert.equal(legacyState([bad, entry(false)]), "conflict");
		assert.equal(legacyState([entry(false), bad]), "conflict");
	}
});

test("Q1 空字符串及纯空白名称归入异常而不是 clear", () => {
	for (const name of ["", " ", "\t\n", "  \r  "]) {
		assert.equal(legacyState([entry(true, name)]), "unknown");
		assert.equal(legacyState([entry(false, name)]), "unknown");
		assert.equal(
			legacyState([
				{
					options: {
						get name() {
							return name;
						},
					},
					disabled: true,
				},
			]),
			"unknown",
		);
	}
});

test("Q1 异常条目与明确禁用组合保持 unknown", () => {
	for (const bad of [
		null,
		{},
		legacyWith({
			optionsGetter() {
				throw new Error("options getter fault");
			},
		}),
		legacyWith({
			name: {
				get() {
					throw new Error("name getter fault");
				},
			},
		}),
		legacyWith({
			name: { value: legacyName },
			disabledGetter() {
				throw new Error("disabled getter fault");
			},
		}),
	]) {
		assert.equal(legacyState([bad, entry(true)]), "unknown");
		assert.equal(legacyState([entry(true), bad]), "unknown");
	}
});

test("Q1 相同条目集合不同顺序满足相同的三态优先级", () => {
	const conflictSet = [null, entry(false), entry(true), entry(undefined)];
	const unknownSet = [entry(true), entry(undefined), null, entry(true)];
	const clearSet = [
		entry(true),
		entry(true),
		entry(true, "another-plugin"),
		entry(true, "third-plugin"),
	];
	const orders = [
		[0, 1, 2, 3],
		[1, 0, 3, 2],
		[2, 3, 0, 1],
		[3, 2, 1, 0],
	];
	for (const order of orders) {
		assert.equal(legacyState(order.map((i) => conflictSet[i])), "conflict");
		assert.equal(legacyState(order.map((i) => unknownSet[i])), "unknown");
		assert.equal(legacyState(order.map((i) => clearSet[i])), "clear");
	}
});

test("Q1 迭代器中途抛错时已确认启用优先，否则 unknown", () => {
	function* ambiguousThenBroken() {
		yield entry(undefined);
		throw new Error("enumeration fault");
	}
	function* abnormalThenBroken() {
		yield null;
		throw new Error("enumeration fault");
	}
	assert.equal(legacyState(ambiguousThenBroken()), "unknown");
	assert.equal(legacyState(abnormalThenBroken()), "unknown");
	assert.equal(checkLegacy(host({ entries: ambiguousThenBroken })), "unknown");
});

test("Q1 条目 name 与 disabled 属性只读取一次", () => {
	for (const disabled of [true, false]) {
		let nameReads = 0;
		let disabledReads = 0;
		const value = legacyWith({
			name: {
				get() {
					nameReads++;
					return legacyName;
				},
			},
			disabledGetter() {
				disabledReads++;
				return disabled;
			},
		});
		assert.equal(legacyState([value]), disabled ? "clear" : "conflict");
		assert.equal(nameReads, 1);
		assert.equal(disabledReads, 1);
	}
	let unrelatedDisabledReads = 0;
	const unrelated = legacyWith({
		name: { value: "another-plugin" },
		disabledGetter() {
			unrelatedDisabledReads++;
			throw new Error("unrelated disabled getter fault");
		},
	});
	assert.equal(legacyState([unrelated]), "clear");
	assert.equal(unrelatedDisabledReads, 0);
});
