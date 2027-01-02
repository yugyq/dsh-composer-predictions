import type { ConfigForm } from "@deepseek-ai/dsh-client-ui-settings/client";
import {
	type ChangeEvent,
	type ComponentType,
	createElement as h,
	useCallback,
	useEffect,
	useRef,
	useState,
	useSyncExternalStore,
} from "react";
import type { Availability, Command, Overview } from "../shared/contract.ts";
import {
	bundleKey,
	configId,
	type Operation,
	type Preferences,
	sharingKeys,
} from "../shared/preferences.ts";
import { guideController, guideEn, guideZh } from "./guide.ts";
import { settingsStyle } from "./settings-style.ts";

const zh = {
	...guideZh,
	clear: "清除预测缓存",
	reset: "重置使用统计",
	confirm: "确认",
	cancel: "取消",
	clearNote: "清除全部会话中的建议并取消预测任务？将保留无建议和冷却记录。",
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
	timing: "预测时效与最近任务",
	sources: "预测来源与消耗",
	reply: "新回复后",
	other: "其他触发",
	calls: "进入模型调用",
	measured: "有用量",
	priced: "有估价",
	typed: "调用中开始输入",
	left: "调用中全部断开",
	timedOut: "调用超时",
	sourceNote:
		"仅含升级后新任务。其他触发包括打开历史或恢复窗口。调用次数不等于账单笔数。输入、全部客户端断开、取消和超时按任务分别计数，可重叠。费用只合计已知估价。",
	recentTask: "最近结束的任务（所有会话）",
	noTask: "本次启动或重置后暂无已结束的任务。",
	early: "输入前已到达",
	unseen: "尚未展示",
	distribution: "有效建议耗时（<2 秒 / 2 至 <5 秒 / ≥5 秒）",
	timingNote:
		"仅比较观察到首次打字且最终生成建议的任务，不含恢复的缓存。尚未展示的建议之后仍可能展示。打开设置时更新。",
	ready: "已生成建议",
	empty: "模型未给出建议",
	skip: "条件不满足，已跳过",
	cooldown: "冷却 60 秒后可再次触发，不会自动重试。",
	timeout: "请求超时",
	canceled: "任务已取消",
	temporary: "临时失败",
	limit: "供应商限流，请稍后再试",
	capacity: "上下文过长或内容不受支持",
	config: "请检查模型配置、登录状态和额度",
	afterAccept: "采纳后的提交",
	compared: "已对比",
	exact: "原样提交",
	expanded: "保留并扩写",
	different: "内容不同",
	retention: "全文保留率",
	skipped: "展示后未采纳便提交",
	feedbackNote:
		"仅在本机对比采纳后同一会话的下一条用户消息。保留率包含原样提交和完整保留建议的扩写。未观察到提交的不计入分母。",
	replyOnly: "仅新回复后预测",
	replyHint: "回复正常结束且输入框可用时才预测。打开历史会话只恢复已有建议。",
	hint: "输入框为空时显示建议，采纳后由你发送。",
	or: "或",
	accept: "采纳",
	scope: "查看数据范围与隐私说明",
	cost: "预测可能额外收费。切换模型后，在下一次主请求前仍可能使用原供应商。",
	hit: "缓存命中率",
	amount: "已知估算费用",
	covered: "计价覆盖率",
	details: "用量与费用明细",
	outcomes: "已知输出 Token（成功含无建议 / 失败 / 未归类）",
	issues: "协议失败",
	truncated: "输出截断",
	reduced: "其中宿主调低上限",
	json: "JSON 格式",
	body: "正文违规",
	tool: "工具调用",
	ending: "异常结束",
	legacy: "未分类",
	unknownCost: "费用未知",
	breakdown: "未缓存 / 读取 / 写入",
	partial: "缓存分项不完整",
	coverage: "用量覆盖率",
	missingCost: "未计价",
	missingUsage: "用量未知",
	noRate: "有用量但未计价",
	api: "按 API 公开价估算，非实际账单",
	rate: "采纳率",
	average: "平均耗时",
	failures: "失败",
	usage: "已知 Token（输入 / 输出）",
	title: "自动预测下一条消息",
	saving: "正在保存…",
	failure: "设置未保存，请检查写入权限或重新打开设置。",
	unavailable: "设置暂不可用。",
	readOnly: "当前配置只读。",
	conflict:
		"旧版续笔已启用，消息预测已暂停。请在插件管理中停用旧版；新版确认安全后会自动恢复。",
	unknown:
		"无法确认旧版续笔是否启用，为避免冲突，消息预测已暂停。请检查 DSH 插件状态并重新打开本页查看；确认旧版未启用后会自动恢复。",
	statusUnavailable:
		"暂时无法读取预测状态，无法确认是否已暂停。请重新打开设置核对。",
	privacy:
		"未启用「仅新回复后预测」时，打开历史会话、重新启用、停止或失败后，即使没有发新消息也可能触发预测。DSH 会将模型可见的上下文和预测指令发送给上次实际使用的模型，可能产生额外费用。上下文可包含系统与项目规则、运行环境、历史消息、推理、摘要、工具记录及附件。允许历史预测时，主请求结束后 24 小时内重启也可能触发，切走会话不会取消已发送的有效请求。缓存命中无保证。DSH 可能读取、转换和上传附件，通过请求扩展附带日志及标识，也可能内部重试或故障切换。关闭上方开关可停止预测，已发出的请求仍可能计费。",
};
const en: Record<keyof typeof zh, string> = {
	replyOnly: "Predict only after new replies",
	replyHint:
		"Requires a completed reply and an available composer. Opening history only restores cached suggestions.",
	...guideEn,
	clear: "Clear prediction cache",
	reset: "Reset usage",
	confirm: "Confirm",
	cancel: "Cancel",
	clearNote:
		"Remove suggestions for all conversations and cancel predictions? Empty results and cooldowns remain.",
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
	timing: "Prediction timing and latest task",
	sources: "Triggers and costs",
	reply: "After new replies",
	other: "Other triggers",
	calls: "Model calls",
	measured: "With usage",
	priced: "With estimate",
	typed: "Typing during call",
	left: "All clients disconnected",
	timedOut: "Call timed out",
	sourceNote:
		"New tasks since upgrade only. Other triggers include browsing history and reopening windows. Calls may differ from billed requests. Typing, disconnection, cancellation and timeout counts can overlap. Costs include known estimates only.",
	recentTask: "Last completed task across chats",
	noTask: "No tasks have finished since startup or reset.",
	early: "Arrived before typing",
	unseen: "Not shown yet",
	distribution: "Suggestion latency (<2 s / 2 to <5 s / ≥5 s)",
	timingNote:
		"Only new suggestions with observed typing are compared. Unseen suggestions may appear later. Updated when settings open.",
	ready: "Suggestion generated",
	empty: "Model gave no suggestion",
	skip: "Skipped because conditions were not met",
	cooldown: "Eligible after 60 seconds. No automatic retry.",
	timeout: "Timed out",
	canceled: "Task cancelled",
	temporary: "Temporary failure",
	limit: "Rate limited. Try again later.",
	capacity: "Context too long or unsupported content",
	config: "Check model settings, sign-in and quota",
	afterAccept: "Submissions after acceptance",
	compared: "Compared",
	exact: "Unchanged",
	expanded: "Extended",
	different: "Different text",
	retention: "Full text retained",
	skipped: "Submitted without accepting",
	feedbackNote:
		"Compared locally with the next user message in the same chat. Retention includes unchanged suggestions and those kept in full with added text. Unobserved submissions are excluded.",
	hint: "Suggestions appear in an empty composer. You decide when to send.",
	or: "or",
	accept: "Accept",
	scope: "Data sharing and privacy",
	cost: "Predictions may cost extra. Until the next main request, predictions may still use the previous provider.",
	hit: "Cache hit rate",
	amount: "Known estimate",
	covered: "Pricing coverage",
	details: "Usage and cost details",
	outcomes: "Known output tokens (success incl. null / failure / unclassified)",
	issues: "Protocol failures",
	truncated: "Truncated",
	reduced: "Of which host lowered cap",
	json: "JSON format",
	body: "Invalid suggestion",
	tool: "Tool call",
	ending: "Abnormal end",
	legacy: "Unclassified",
	unknownCost: "Cost unknown",
	breakdown: "Uncached / read / write",
	partial: "Incomplete cache data",
	coverage: "Usage coverage",
	missingCost: "Unpriced",
	missingUsage: "Unknown usage",
	noRate: "Usage without price",
	api: "Public API estimate, not a bill",
	rate: "Acceptance",
	average: "Average latency",
	failures: "Failures",
	usage: "Known tokens (input / output)",
	title: "Predict the next message",
	saving: "Saving…",
	failure: "Settings were not saved. Check write access or reopen this page.",
	unavailable: "Settings are unavailable.",
	readOnly: "This configuration is read-only.",
	conflict:
		"Predictions paused because legacy Quill is enabled. Disable legacy Quill in Plugins; Next resumes automatically after confirming it is safe.",
	unknown:
		"Predictions paused because legacy Quill status cannot be confirmed, to avoid conflicts. Check DSH plugins and reopen this page; Next resumes automatically once legacy Quill is confirmed disabled.",
	statusUnavailable:
		"Unable to read prediction status right now, so it is unclear whether predictions are paused. Reopen Settings to check again.",
	privacy:
		"Unless restricted to new replies, opening history, re-enabling, stopping or a failed turn can trigger predictions without a new message. DSH sends model-visible context and prediction instructions to the last model used by the conversation. Extra charges may apply. Context may include system and project rules, environment, messages, reasoning, summaries, tool records and attachments. When history predictions are allowed, restarting within 24 hours of the last main request may trigger predictions. Switching away does not cancel valid requests already sent. Cache hits are not guaranteed. DSH may read, convert and upload attachments, include logs and identifiers via request extensions, retry or fail over. Turn off the switch above to stop predictions. Requests already sent may still incur charges.",
};
type Result<T> = Promise<{ ok: true; value: T } | { ok: false }>;
type Page = { view: "summary" | "page" };
type T = (key: keyof typeof zh) => string;
type Status = Availability | "statusUnavailable";
function statusOf(result: unknown): Status {
	if (!result || typeof result !== "object") return "statusUnavailable";
	const { ok, value } = result as { ok?: unknown; value?: unknown };
	if (ok !== true) return "statusUnavailable";
	return value === "clear" || value === "conflict" || value === "unknown"
		? value
		: "statusUnavailable";
}
interface SettingsContext {
	configForms: { get<T>(id: string): ConfigForm<T> };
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
}
const ns = "composerQuillNext";
const slot = "plugins.bundle.config";
function detailHeading(title: string, value: string) {
	return h(
		"summary",
		{ className: "cp-summary" },
		h("span", null, title),
		h("span", null, value),
	);
}
function triggerPanel(rows: NonNullable<Overview["triggers"]>, t: T) {
	return h(
		"details",
		{ className: "cp-detail" },
		detailHeading(
			t("sources"),
			t("calls") + " " + (rows.reply.calls + rows.other.calls),
		),
		...(["reply", "other"] as const).map((key) => {
			const row = rows[key];
			return h(
				"div",
				{ className: "cp-meter", key },
				h("b", null, t(key)),
				h("span", null, t("tasks"), " ", row.started),
				...(
					["calls", "measured", "priced", "valid", "shown", "accepted"] as const
				).map((k) => h("span", { key: k }, t(k), " ", row[k])),
				h(
					"span",
					null,
					t("rate"),
					" ",
					row.shown ? ((row.accepted * 100) / row.shown).toFixed(1) + "%" : "—",
				),
				h(
					"span",
					null,
					t("amount"),
					" ",
					row.priced
						? "CNY " +
								(row.cnyNano / 1e9).toLocaleString("en-US", {
									maximumFractionDigits: 9,
								})
						: "—",
				),
				...(["typed", "left", "canceled", "timedOut"] as const).map((k) =>
					h("span", { key: k }, t(k), " ", row[k]),
				),
			);
		}),
		h("small", null, t("sourceNote")),
	);
}
function timingPanel(o: Overview, t: T) {
	const last = o.latest;
	const counts = o.timing;
	const ratio = (a: number, b: number) =>
		b ? `${((100 * a) / b).toFixed(1)}% (${a}/${b})` : "—";
	return h(
		"details",
		{ className: "cp-detail" },
		detailHeading(t("timing"), last ? t(last.result) : "—"),
		last
			? h(
					"div",
					{ className: "cp-meter" },
					h("b", null, t("recentTask")),
					h("span", null, new Date(last.at).toLocaleString()),
					h("span", null, last.provider, " / ", last.model),
					h("span", null, Math.round(last.elapsed), " ms"),
					(last.result === "timeout" || last.result === "temporary") &&
						h("small", null, t("cooldown")),
				)
			: h("small", null, t("noTask")),
		h(
			"div",
			{ className: "cp-meter" },
			counts &&
				h(
					"span",
					null,
					t("early"),
					" ",
					ratio(counts.early, counts.early + counts.late),
				),
			h(
				"span",
				null,
				t("unseen"),
				" ",
				ratio(Math.max(0, o.valid - o.shown), o.valid),
			),
			counts &&
				h(
					"span",
					null,
					t("distribution"),
					" ",
					h(
						"span",
						{ className: "cp-range" },
						[counts.under2, counts.under5, counts.slow].join(" / "),
					),
				),
		),
		h("small", null, t("timingNote")),
	);
}
function feedbackPanel(f: NonNullable<Overview["feedback"]>, t: T) {
	const retained = f.exact + f.expanded;
	const compared = retained + f.different;
	const rate = compared ? ((100 * retained) / compared).toFixed(1) + "%" : "—";
	return h(
		"details",
		{ className: "cp-detail" },
		detailHeading(t("afterAccept"), t("retention") + " " + rate),
		h(
			"div",
			{ className: "cp-meter" },
			h("b", null, t("compared"), " ", compared),
			...(["exact", "expanded", "different"] as const).map((k) =>
				h("span", { key: k }, t(k), " ", f[k]),
			),
		),
		h("small", null, t("feedbackNote")),
	);
}
function usagePanel(o: Overview, t: T) {
	type Meter = Omit<Overview["groups"][number], "provider" | "model">;
	const pct = (a: number, b: number) =>
		b ? ((100 * a) / b).toFixed(1) + "%" : "—";
	function amount(c: Meter) {
		const money = new Map<string, number>();
		for (const q of c.charges)
			money.set(q.currency, (money.get(q.currency) ?? 0) + q.nano);
		return [...money]
			.map(
				([code, n]) =>
					code +
					" " +
					(n / 1e9).toLocaleString("en-US", { maximumFractionDigits: 9 }),
			)
			.join(" · ");
	}
	function summary(c: Meter) {
		const cost = c === o ? undefined : amount(c);
		return h(
			"div",
			{ className: "cp-meter" },
			h(
				"span",
				null,
				t("usage"),
				" ",
				c.measured ? c.input + c.read + c.write + " / " + c.output : "—",
			),
			h("span", null, t("hit"), " ", pct(c.knownRead, c.knownInput)),
			cost !== undefined &&
				h(
					"span",
					null,
					cost ? t("amount") + " " + cost : c.tasks ? t("unknownCost") : "—",
				),
			h("span", null, t("covered"), " ", pct(c.priced, c.tasks)),
			c.complete < c.measured && h("span", null, t("partial")),
		);
	}
	function diagnostics() {
		const d = o.diagnostics;
		if (!d) return null;
		const legacy =
			o.protocol - d.truncated - d.json - d.body - d.tool - d.ending;
		return h(
			"div",
			{ className: "cp-detail" },
			h(
				"div",
				null,
				t("outcomes"),
				" ",
				[
					d.successOutput,
					d.failureOutput,
					o.output - d.successOutput - d.failureOutput,
				].join(" / "),
			),
			h(
				"div",
				{ className: "cp-meter" },
				h("b", null, t("issues"), " ", o.protocol),
				...(
					[
						"truncated",
						"reduced",
						"json",
						"body",
						"tool",
						"ending",
						"legacy",
					] as const
				).map((k) =>
					h("span", { key: k }, t(k), " ", k === "legacy" ? legacy : d[k]),
				),
			),
		);
	}
	function details(c: Meter) {
		return h(
			"div",
			{ className: "cp-meter" },
			h(
				"span",
				null,
				t("breakdown"),
				" ",
				c.measured
					? [
							c.input,
							...[c.read, c.write].map((n) =>
								n || c.complete === c.measured ? n : "—",
							),
						].join(" / ")
					: "—",
			),
			h("span", null, t("coverage"), " ", pct(c.measured, c.tasks)),
			h(
				"span",
				null,
				t("missingCost"),
				" ",
				c.tasks - c.priced,
				" (",
				t("missingUsage"),
				" ",
				c.tasks - c.measured,
				", ",
				t("noRate"),
				" ",
				c.measured - c.priced,
				")",
			),
			...c.charges.map((q) =>
				h(
					"span",
					{ key: q.source + q.currency },
					q.source === "api" ? t("api") : q.source,
				),
			),
		);
	}
	const cost = amount(o);
	return h(
		"details",
		{ className: "cp-detail" },
		detailHeading(
			t("details"),
			cost ? t("amount") + " " + cost : o.tasks ? t("unknownCost") : "—",
		),
		summary(o),
		details(o),
		diagnostics(),
		...o.groups.map((g) =>
			h(
				"div",
				{
					className: "cp-detail",
					key: JSON.stringify([g.provider, g.model]),
				},
				h("b", null, g.provider + " / " + g.model),
				h("span", null, " · ", t("tasks"), " ", g.tasks),
				summary(g),
				details(g),
			),
		),
	);
}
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
	let guide: ReturnType<typeof guideController> | undefined;
	ctx.effect(() => {
		let running = true;
		void mounted.then((service) => {
			if (!running || !service || !ctx.configForms) return;
			guide = guideController(
				ctx.configForms.get<Preferences>(configId),
				t,
				async () => {
					const response = await service.manage("inspect");
					if (!response.ok) throw Error("Owner access required");
					return response.value.setupRequired === true;
				},
			);
		});
		return () => {
			running = false;
			guide?.dispose();
			guide = undefined;
		};
	});
	// biome-ignore lint/correctness/noComponentHookFactories: 这是宿主插槽注册入口，只在插件挂载时执行一次。
	function Settings({ view }: Page) {
		// 插件页不传入行表单，继续使用原配置命名空间和修订号。
		const form = ctx.configForms.get<Preferences>(configId);
		const current = useSyncExternalStore(
			useCallback((listener: () => void) => form.subscribe(listener), [form]),
			() => form.getSnapshot(),
		);
		const [busy, setBusy] = useState(false);
		const [failed, setFailed] = useState(false);
		const [status, setStatus] = useState<Status>();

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
				let next: Status;
				try {
					const service = await mounted;
					next = service
						? statusOf(await service.availability())
						: "statusUnavailable";
				} catch {
					next = "statusUnavailable";
				}
				if (active && ticket === revision) setStatus(next);
			};
			void update();
			window.addEventListener("focus", update);
			return () => {
				active = false;
				window.removeEventListener("focus", update);
			};
		}, [view, current?.revision]);
		if (view === "summary") return t("title");
		const state = current?.value;
		const initial = overview?.setupRequired === true && state?.setupV1 !== true;
		const disabled =
			busy ||
			current?.status !== "ready" ||
			!current.writable ||
			current.revision === undefined;
		async function save(op: Operation) {
			if (disabled || current?.revision === undefined) return;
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
		const toggle = (
			key: keyof Preferences,
			label: "title" | "replyOnly",
			hint: "hint" | "replyHint",
		) =>
			h(
				"label",
				{ className: "cp-row cp-toggle" },
				h("span", null, h("b", null, t(label)), h("small", null, t(hint))),
				h("input", {
					type: "checkbox",
					role: "switch",
					"aria-label": t(label),
					checked:
						key === "enabled"
							? !initial && state?.enabled !== false
							: state?.replyOnly === true,
					disabled:
						disabled ||
						initial ||
						(key === "replyOnly" && state?.enabled === false),
					onChange: (e: ChangeEvent<HTMLInputElement>) =>
						void save({ op: "set", path: [key], value: e.target.checked }),
				}),
			);
		const notice = (message: string) =>
			h("div", { role: "status", className: "cp-notice" }, message);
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
			{
				className: "cp-prefs",
				"data-quill-next-ready":
					current.status === "ready" && state ? "" : undefined,
				"aria-label": t("title"),
				"aria-busy": busy,
			},
			h("style", null, settingsStyle),
			status && status !== "clear" && notice(t(status)),
			initial && notice(t("pendingGuide")),
			overview &&
				state &&
				h(
					"div",
					{ className: "cp-box" },
					h(
						"div",
						{ className: "cp-row" },
						h(
							"button",
							{ type: "button", disabled, onClick: () => guide?.show(initial) },
							t("guide"),
						),
					),
					h("small", null, t("note")),
					h(
						"p",
						null,
						sharingKeys
							.filter((k) => state[k] === true)
							.map((k) => t(k))
							.join(" / ") || t("none"),
					),
				),
			current?.status !== "ready" || !state
				? notice(t("unavailable"))
				: h(
						"div",
						{ className: "cp-box" },
						toggle("enabled", "title", "hint"),
						toggle("replyOnly", "replyOnly", "replyHint"),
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
							),
						),
					),
			current && !current.writable && notice(t("readOnly")),
			busy && notice(t("saving")),
			failed && notice(t("failure")),
			h(
				"div",
				null,
				h("div", { className: "cp-cost" }, t("cost")),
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
						overview.feedback &&
							h("span", null, t("skipped"), " ", overview.feedback.skipped),
					),
					timingPanel(overview, t),
					overview.triggers && triggerPanel(overview.triggers, t),
					overview.feedback && feedbackPanel(overview.feedback, t),
					usagePanel(overview, t),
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
										disabled: disabled || initial,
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
		ctx.slots.register({ name: slot, key: bundleKey, locale: ns }, Settings),
	);
}
export type SettingsHost = SettingsContext;
