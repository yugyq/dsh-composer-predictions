import { settingsStyle } from "./settings-style.ts";
import {
	createElement as h,
	useEffect,
	useState,
	useRef,
	type ChangeEvent,
	type ComponentType,
} from "react";
import {
	rowKey,
	selectRoute,
	validRoute,
	type Route,
	type Preferences,
	type Operation,
} from "../shared/preferences.ts";
import type { Availability, Command, Overview } from "../shared/contract.ts";
const zh = {
	clear: "清除预测缓存",
	reset: "重置使用统计",
	confirm: "确认",
	cancel: "取消",
	clearNote:
		"清除全部会话中的建议并取消预测任务？将保留拒绝、无建议和冷却记录。",
	resetNote: "开始新的统计周期？已有建议和配置不会改变。",
	degraded:
		"本地保存不可用，重启后记录可能丢失或已清除的建议可能恢复。请检查存储后重试。",
	blocked: "部分模型不可用，请检查供应商与模型配置。",
	stats: "使用统计",
	local: "仅在本机累计",
	tasks: "预测任务",
	valid: "有效建议",
	shown: "已展示",
	accepted: "已采纳",
	hint: "输入框为空时显示建议，采纳后由你发送。",
	or: "或",
	accept: "采纳",
	dismiss: "拒绝",
	scope: "查看数据范围与隐私说明",
	cost: "默认开启。预测会发送会话上下文，可能产生额外费用。选择其他模型可能将数据发送给另一供应商。",
	rate: "采纳率",
	average: "平均耗时",
	failures: "失败",
	usage: "已知 Token（输入 / 输出）",
	title: "自动预测下一条消息",
	model: "预测模型",
	follow: "跟随当前会话",
	saving: "正在保存…",
	failure: "设置未保存，请检查写入权限或重新打开设置。",
	unavailable: "设置暂不可用。",
	readOnly: "当前配置只读。",
	missing: "当前模型不在目录中。插件不会自行切换模型。",
	catalog: "模型目录暂不可用。",
	conflict: "旧版续笔已启用，消息预测已暂停。停用旧版后自动重新检查。",
	unknown: "无法确认旧版状态，请勿同时启用续笔与消息预测。",
	privacy:
		"默认开启。打开历史会话、重新启用、停止或失败后，即使没有发新消息也可能触发预测。DSH 会将模型可见的上下文和预测指令发送给所选模型，可能产生额外费用。上下文可包含系统与项目规则、运行环境、历史消息、推理、摘要、工具记录及附件。独立选择模型可能将这些数据交给另一供应商。DSH 可能读取、转换和上传附件，通过请求扩展附带日志及标识，也可能内部重试或故障切换。关闭上方开关可停止预测，已发出的请求仍可能计费。",
};
const en: Record<keyof typeof zh, string> = {
	clear: "Clear prediction cache",
	reset: "Reset usage",
	confirm: "Confirm",
	cancel: "Cancel",
	clearNote:
		"Remove suggestions for all conversations and cancel predictions? Dismissals, empty results and cooldowns remain.",
	resetNote:
		"Start a new reporting period? Suggestions and settings stay unchanged.",
	degraded:
		"Storage unavailable. Records may be lost or cleared suggestions may return after restart. Check storage and retry.",
	blocked:
		"Some models are unavailable. Check the model and provider settings.",
	stats: "Usage",
	local: "Stored locally",
	tasks: "Tasks",
	valid: "Suggestions",
	shown: "Shown",
	accepted: "Accepted",
	hint: "Suggestions appear in an empty composer. You decide when to send.",
	or: "or",
	accept: "Accept",
	dismiss: "Dismiss",
	scope: "Data sharing and privacy",
	cost: "Enabled by default. Sending context for predictions may cost extra. Choosing a different model may share data with another provider.",
	rate: "Acceptance",
	average: "Average latency",
	failures: "Failures",
	usage: "Known tokens (input / output)",
	title: "Predict the next message",
	model: "Prediction model",
	follow: "Follow current conversation",
	saving: "Saving…",
	failure: "Settings were not saved. Check write access or reopen this page.",
	unavailable: "Settings are unavailable.",
	readOnly: "This configuration is read-only.",
	missing:
		"The selected model is absent from the catalog. The plugin will not switch automatically.",
	catalog: "Model catalog unavailable.",
	conflict:
		"Predictions paused because Quill is enabled. Disabling Quill triggers a new check.",
	unknown: "Quill status is unknown. Avoid enabling both plugins together.",
	privacy:
		"Enabled by default. Opening history, re-enabling, stopping or a failed turn can trigger predictions without a new message. DSH sends model-visible context and prediction instructions to the selected model. Extra charges may apply. Context may include system and project rules, environment, messages, reasoning, summaries, tool records and attachments. A separate model may send this data to another provider. DSH may read, convert and upload attachments, include logs and identifiers via request extensions, retry or fail over. Turn off the switch above to stop predictions. Requests already sent may still incur charges.",
};
type Form = {
	state: {
		status: string;
		revision?: number;
		value?: Preferences;
		writable: boolean;
	};
	mutate(ops: Operation[], revision: number): Promise<boolean>;
};
type Group = {
	id: string;
	name: string;
	models: { id: string; name: string }[];
};
type Result<T> = Promise<{ ok: true; value: T } | { ok: false }>;
type Page = { view: "summary" | "page"; form?: Form };
type T = (key: keyof typeof zh) => string;
interface SettingsContext {
	locale: {
		register(ns: string, values: { zh: typeof zh; en: typeof en }): () => void;
		bind(ns: string): T;
	};
	effect(fn: () => () => void): unknown;
	slots: {
		inject(name: string, fn: () => () => void): void;
		register(
			options: { name: string; key: string; locale: string },
			view: ComponentType<Page>,
		): () => void;
	};
	get(
		name: "remote:models",
	): { catalog(): Result<{ groups: Group[] }> } | undefined;
}
const ns = "composerPredictions";
const slot = "plugins.row.config";
export function registerSettings(
	ctx: SettingsContext,
	mounted: Promise<
		| {
				manage(op: Command): Result<Overview>;
				availability(): Result<Availability>;
		  }
		| undefined
	>,
) {
	ctx.effect(() => ctx.locale.register(ns, { zh, en }));
	const t = ctx.locale.bind(ns);
	// biome-ignore lint/correctness/noComponentHookFactories: 这是宿主插槽注册入口，只在插件挂载时执行一次。
	function Settings({ view, form }: Page) {
		const [busy, setBusy] = useState(false);
		const [failed, setFailed] = useState(false);
		const [status, setStatus] = useState<Availability>();
		const [groups, setGroups] = useState<Group[] | null>();
		const current = form?.state;
		const [overview, setOverview] = useState<Overview>();
		const [pending, setPending] = useState<"clear" | "reset">();
		const serial = useRef(0);
		const actions = useRef<HTMLDivElement>(null);
		const restoreFocus = useRef<string | null>(null);
		useEffect(() => {
			if (!restoreFocus.current) return;
			const target = pending ? "cancel" : restoreFocus.current;
			actions.current
				?.querySelector<HTMLButtonElement>(`[data-action="${target}"]`)
				?.focus();
			if (!pending) restoreFocus.current = null;
		}, [pending]);
		async function manage(op: Command) {
			const request = ++serial.current;
			try {
				const result = await (await mounted)?.manage(op);
				if (request === serial.current) {
					if (result?.ok) setOverview(result.value);
					if (!result?.ok && op !== "inspect") setFailed(true);
				}
			} catch {
				if (op !== "inspect") setFailed(true);
			}
		}
		// biome-ignore lint/correctness/useExhaustiveDependencies: manage 只读取挂载时固定的服务和稳定的 ref、setter。每次渲染重查会形成循环。
		useEffect(() => {
			if (view === "page") void manage("inspect");
		}, [view]);

		// biome-ignore lint/correctness/useExhaustiveDependencies: 配置修订号是主动刷新可用状态的信号，即使查询无须传入它。
		useEffect(() => {
			if (view !== "page") return;
			let active = true;
			let revision = 0;
			const update = async () => {
				const ticket = ++revision;
				try {
					const service = await mounted;
					const r = await service?.availability();
					if (active && ticket === revision)
						setStatus(r?.ok ? r.value : "unknown");
				} catch {
					if (active && ticket === revision) setStatus("unknown");
				}
			};
			void update();
			window.addEventListener("focus", update);
			return () => {
				active = false;
				window.removeEventListener("focus", update);
			};
		}, [view, current?.revision]);
		useEffect(() => {
			if (view !== "page" || current?.status !== "ready") return;
			let active = true;
			void (async () => {
				try {
					const r = await ctx.get("remote:models")?.catalog();
					if (active) setGroups(r?.ok ? r.value.groups : null);
				} catch {
					if (active) setGroups(null);
				}
			})();
			return () => {
				active = false;
			};
		}, [view, current?.status]);
		if (view === "summary") return t("title");
		const state = current?.value;
		const selected = state?.route === "session" ? undefined : state?.route;
		const items = (groups ?? [])
			.flatMap((g) =>
				g.models.map((m) => ({
					provider: g.id,
					model: m.id,
					label: `${g.name} / ${m.name}`,
				})),
			)
			.filter(validRoute);
		const index = selected
			? items.findIndex(
					(r) => r.model === selected.model && r.provider === selected.provider,
				)
			: -1;
		const disabled =
			busy ||
			current?.status !== "ready" ||
			!current.writable ||
			current.revision === undefined;
		async function save(op: Operation) {
			if (!form || disabled || current?.revision === undefined) return;
			setFailed(false);
			setBusy(true);
			try {
				setFailed(!(await form.mutate([op], current.revision)));
			} catch {
				setFailed(true);
			} finally {
				setBusy(false);
			}
		}
		const notice = (message: string) =>
			h("div", { role: "status", className: "cp-notice" }, message);
		const choose = (route?: Route) => void save(selectRoute(route));
		const stat = (
			label: keyof typeof zh,
			value: number | string,
			main = false,
			extra?: ReturnType<typeof h>,
		) =>
			h(
				"dl",
				{ className: main ? "cp-primary" : undefined },
				h("dt", null, t(label)),
				h("dd", null, value, extra),
			);
		const rate = overview?.shown
			? (100 * overview.accepted) / overview.shown
			: undefined;
		const closePrompt = () => setPending(undefined);
		return h(
			"section",
			{ className: "cp-prefs", "aria-label": t("title"), "aria-busy": busy },
			h("style", null, settingsStyle),
			status && status !== "clear" && notice(t(status)),
			current?.status !== "ready" || !state
				? notice(t("unavailable"))
				: h(
						"div",
						{ className: "cp-box" },
						h(
							"label",
							{ className: "cp-row cp-toggle" },
							h(
								"span",
								null,
								h("b", null, t("title")),
								h("small", null, t("hint")),
							),
							h("input", {
								type: "checkbox",
								role: "switch",
								"aria-label": t("title"),
								checked: state.enabled !== false,
								disabled,
								onChange: (e: ChangeEvent<HTMLInputElement>) =>
									void save({
										op: "set",
										path: ["enabled"],
										value: e.target.checked,
									}),
							}),
						),
						h(
							"label",
							{ className: "cp-row cp-model" },
							h("b", null, t("model")),
							h(
								"select",
								{
									"aria-label": t("model"),
									disabled: disabled || groups === undefined,
									value: selected ? String(index) : "follow",
									onChange: (e: ChangeEvent<HTMLSelectElement>) => {
										const v = e.target.value;
										if (v === "follow") choose();
										else if (items[Number(v)]) choose(items[Number(v)]);
									},
								},
								h("option", { value: "follow" }, t("follow")),
								selected &&
									index === -1 &&
									h(
										"option",
										{ value: "-1", disabled: true },
										`${selected.provider} / ${selected.model}`,
									),
								...items.map((item, i) =>
									h("option", { key: i, value: String(i) }, item.label),
								),
							),
						),
						h(
							"div",
							{ className: "cp-row" },
							h(
								"div",
								{ className: "cp-keys" },
								h("kbd", null, "Tab"),
								t("or"),
								h("kbd", null, "→"),
								t("accept"),
								h("kbd", null, "Esc"),
								t("dismiss"),
							),
						),
					),
			current && !current.writable && notice(t("readOnly")),
			groups === null && notice(t("catalog")),
			groups && selected && index === -1 && notice(t("missing")),
			busy && notice(t("saving")),
			failed && notice(t("failure")),
			h(
				"div",
				null,
				h("div", null, t("cost")),
				h(
					"details",
					null,
					h("summary", null, t("scope")),
					h("small", null, t("privacy")),
				),
			),
			overview?.degraded && notice(t("degraded")),
			overview?.blocked && notice(t("blocked")),
			overview &&
				h(
					"div",
					null,
					h(
						"div",
						{ className: "cp-heading" },
						h("b", null, t("stats")),
						h("small", null, t("local")),
					),
					h(
						"div",
						{ className: "cp-stats" },
						stat(
							"rate",
							rate === undefined ? "—" : `${rate.toFixed(1)}%`,
							true,
							rate === undefined
								? undefined
								: h(
										"div",
										{ className: "cp-track", "aria-hidden": true },
										h("span", { style: { width: `${Math.min(rate, 100)}%` } }),
									),
						),
						stat(
							"average",
							overview.valid
								? `${Math.round(overview.elapsed / overview.valid)} ms`
								: "—",
							true,
						),
						h(
							"div",
							{ className: "cp-counts" },
							...(["tasks", "valid", "shown", "accepted"] as const).map((k) =>
								h(
									"dl",
									{ key: k },
									h("dt", null, t(k)),
									h("dd", null, overview[k]),
								),
							),
						),
					),
					h(
						"div",
						{ className: "cp-foot" },
						h("span", null, t("failures"), " ", overview.failed),
						h(
							"span",
							null,
							t("usage"),
							" ",
							overview.measured ? overview.input : "—",
							" / ",
							overview.measured ? overview.output : "—",
						),
					),
				),
			overview &&
				h(
					"div",
					{
						className: "cp-actions",
						ref: actions,
						onKeyDown: (e: import("react").KeyboardEvent) => {
							if (
								e.key === "Escape" &&
								pending &&
								!busy &&
								!e.nativeEvent.isComposing
							) {
								e.stopPropagation();
								e.preventDefault();
								closePrompt();
							}
						},
					},
					pending
						? [
								h(
									"p",
									{ key: "prompt", role: "alert" },
									t(pending === "clear" ? "clearNote" : "resetNote"),
								),
								h(
									"button",
									{
										key: "cancel",
										"data-action": "cancel",
										type: "button",
										disabled: busy,
										onClick: closePrompt,
									},
									t("cancel"),
								),
								h(
									"button",
									{
										key: "confirm",
										className: "cp-confirm",
										type: "button",
										disabled,
										onClick: async () => {
											setBusy(true);
											setFailed(false);
											await manage(pending);
											closePrompt();
											setBusy(false);
										},
									},
									t("confirm"),
								),
							]
						: (["clear", "reset"] as const).map((op) =>
								h(
									"button",
									{
										type: "button",
										key: op,
										disabled,
										"data-action": op,
										onClick: () => {
											restoreFocus.current = op;
											setPending(op);
										},
									},
									t(op),
								),
							),
				),
		);
	}
	ctx.slots.inject(slot, () =>
		ctx.slots.register({ name: slot, key: rowKey, locale: ns }, Settings),
	);
}
export type SettingsHost = SettingsContext;
