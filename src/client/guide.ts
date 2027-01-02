import type { ConfigForm } from "@deepseek-ai/dsh-client-ui-settings/client";
import {
	type Operation,
	type Preferences,
	sharingKeys,
} from "../shared/preferences.ts";

export const guideZh = {
	guide: "使用引导与统计偏好",
	pendingGuide: "首次设置尚未完成，预测已暂停。",
	intro: "按 Tab 或 → 采纳，只填入草稿。直接打字即可忽略。",
	modeLabel: "什么时候预测？",
	replies: "仅新回复后预测（推荐）",
	history: "也允许打开历史会话时预测",
	off: "关闭自动预测",
	warning:
		"请先停用旧版续笔。预测会向模型供应商发送上下文，可能包含附件并产生额外费用。",
	sharing: "统计分享偏好（可选）",
	note: "偏好仅存本机，不上传统计。未来分享需重新同意。",
	shareActive: "活跃计数 · 当天是否使用过",
	shareEffect: "预测效果 · 触发、展示和采纳次数",
	shareTiming: "时效与中断 · 耗时区间、输入、断开及取消次数",
	shareCompatibility: "兼容性 · 版本系列、系统和模型类别、错误次数",
	shareUsage: "用量区间 · Token 规模与缓存命中率，不含金额",
	example: "预测示例",
	sample: "请把这两种方案整理成对比表。",
	welcome: "欢迎使用续笔",
	none: "未选择任何分享项目",
	selectAll: "全选",
	deselectAll: "取消全选",
	saveGuide: "保存设置",
	guideClose: "关闭",
	firstClose: "直接关闭将停用预测。",
	guideFailed: "未能保存。请关闭后重新打开设置，核对是否有其他窗口修改。",
};
export const guideEn: Record<keyof typeof guideZh, string> = {
	guide: "Getting started and sharing preferences",
	pendingGuide: "Predictions are paused until setup is complete.",
	intro: "Tab or → fills your draft without sending. Type to ignore.",
	modeLabel: "When should Quill predict?",
	replies: "New replies only",
	history: "Include history",
	off: "Turn predictions off",
	warning:
		"Predictions send context and possibly attachments through DSH to your provider. Charges may apply. Disable legacy Quill first.",
	sharing: "Sharing options",
	note: "Preferences stay local. No statistics are sent. Future sharing requires fresh consent.",
	shareActive: "Activity · whether you used Quill today",
	shareEffect: "Results · triggers, displays and acceptances",
	shareTiming:
		"Timing · latency ranges, typing, disconnections and cancellations",
	shareCompatibility:
		"Compatibility · version families, OS, model category and error counts",
	shareUsage: "Usage ranges · tokens and cache hits, no amounts",
	example: "Example suggestion",
	sample: "Compare both options in a table.",
	welcome: "Welcome to Quill Next",
	none: "No sharing preferences selected",
	selectAll: "Select all",
	deselectAll: "Deselect all",
	saveGuide: "Save settings",
	guideClose: "Close",
	firstClose: "Close to turn off predictions.",
	guideFailed:
		"Could not save. Close and reopen settings to check for changes from another window.",
};
type T = (key: keyof typeof guideZh) => string;
const style = `
dialog.qn-guide{box-sizing:border-box;color-scheme:light dark;color:var(--dsw-alias-label-primary,CanvasText);background:Canvas;max-height:90dvh;width:min(480px,94vw);padding:0;border:1px solid color-mix(in srgb,currentColor 18%,transparent);border-radius:18px;box-shadow:0 15px 70px #0003;font:14px/1.55 system-ui,sans-serif;overflow:auto}
dialog.qn-guide[open]{display:flex;flex-direction:column;overflow:hidden}
.qn-guide section{min-height:0;overflow:auto}
.qn-guide header,.qn-guide footer{flex:none}
.qn-guide footer small{flex:1;min-width:98px}
.qn-guide::backdrop{background:#11232559}
.qn-guide header,.qn-guide footer{display:flex;gap:8px;align-items:center;justify-content:space-between}
.qn-guide header{padding:16px 20px 0}.qn-guide section{padding:0 20px 14px}
.qn-guide h2{font-size:18px;margin:0}.qn-guide p{margin:8px 0 14px}
.qn-guide button,.qn-guide select{font:inherit;color:inherit;background:Canvas;border:1px solid color-mix(in srgb,currentColor 24%,transparent);border-radius:9px;padding:7px 10px;cursor:pointer}
.qn-guide select{display:block;width:100%;margin:5px 0}
.qn-guide label{display:flex;align-items:center;gap:8px;padding:5px 0;cursor:pointer}
.qn-guide input{accent-color:#167568;flex:none;width:16px;height:16px}
.qn-guide aside{background:color-mix(in srgb,#16987f 8%,Canvas);border-radius:12px;padding:12px 14px;margin:14px 0}
.qn-guide aside b{font-size:12px;color:light-dark(#10665d,#79d5c3)}
.qn-guide aside div{display:flex;align-items:center;justify-content:space-between;gap:8px;background:Canvas;border:1px solid color-mix(in srgb,currentColor 14%,transparent);border-radius:9px;padding:10px;margin:6px 0}
.qn-guide aside span{color:color-mix(in srgb,CanvasText 64%,Canvas);border-inline-start:2px solid #16987f;padding-inline-start:4px}
.qn-guide kbd{border:1px solid color-mix(in srgb,currentColor 24%,transparent);border-bottom-width:2px;border-radius:5px;padding:1px 6px;font-size:12px}
.qn-guide .qn-options{position:relative;border-top:1px solid color-mix(in srgb,currentColor 13%,transparent);padding-top:10px}
.qn-guide summary{cursor:pointer;font-weight:600;padding:5px 0;padding-inline-end:96px}
.qn-guide summary span{display:inline-block;margin-inline-start:6px;font-weight:400;font-variant-numeric:tabular-nums}
.qn-guide .qn-options>button{position:absolute;inset-inline-end:0;top:10px;font-size:13px;padding:5px 10px;font-weight:600;color:light-dark(#10665d,#79d5c3);background:color-mix(in srgb,#16987f 8%,Canvas)}
.qn-guide button:disabled{cursor:default;opacity:.55}
.qn-guide footer button{margin-inline-start:auto;padding-inline:20px}
.qn-guide header button{border:none;font-size:19px;padding:1px 8px}
.qn-guide :is(button,select,input){scroll-margin-block-end:100px}
.qn-guide small{display:block;font-size:13px;margin:6px 0;opacity:.87}
.qn-guide footer{flex-wrap:wrap;background:Canvas;padding:12px 20px;border-top:1px solid color-mix(in srgb,currentColor 13%,transparent)}
.qn-guide footer button:last-child{background:#10665d;color:white}
@media(max-height:650px){
.qn-guide header{padding:6px 16px 0}.qn-guide section{padding:0 16px 6px;font-size:13px;line-height:1.4}
.qn-guide aside{padding:6px 10px;margin:6px 0}.qn-guide aside div{padding:6px}
.qn-guide footer{padding:6px 16px}.qn-guide footer button{padding-inline:12px}
.qn-guide p{margin:6px 0}.qn-guide small{font-size:12px;margin:3px 0}.qn-guide .qn-options{padding-top:4px}.qn-guide .qn-options>button{top:4px}
}
.qn-guide [role=alert]{font-weight:600}.qn-guide :focus-visible{outline:2px solid #4091df;outline-offset:2px}
`;
// 挂在文档顶层，不占用输入框插槽，也不依赖当前会话是否存在。
export function guideController(
	form: ConfigForm<Preferences>,
	t: T,
	inspect: () => Promise<boolean>,
) {
	let disposed = false,
		checked = false,
		checking = false;
	let dialog: HTMLDialogElement | undefined, openedRevision: number | undefined;
	function remove() {
		const old = dialog;
		dialog = undefined;
		old?.close();
		old?.remove();
	}
	function show(first: boolean) {
		const snap = form.getSnapshot(),
			v = snap.value,
			rev = snap.revision;
		if (
			disposed ||
			dialog ||
			snap.status !== "ready" ||
			!snap.writable ||
			!v ||
			rev === undefined
		)
			return;
		const d = document.createElement("dialog");
		if (typeof d.showModal !== "function") return;
		d.className = "qn-guide";
		d.setAttribute("aria-label", t("guide"));
		function add<K extends keyof HTMLElementTagNameMap>(
			root: HTMLElement,
			tag: K,
			text = "",
		) {
			const el = document.createElement(tag);
			el.textContent = text;
			root.append(el);
			return el;
		}
		add(d, "style", style);
		const header = add(d, "header");
		add(header, "h2", first ? t("welcome") : t("guide"));
		const close = add(header, "button", "×");
		close.setAttribute("aria-label", t("guideClose"));
		const main = add(d, "section");
		const example = add(main, "aside");
		add(example, "b", t("example"));
		const draft = add(example, "div");
		add(draft, "span", t("sample"));
		add(draft, "kbd", "Tab");
		add(example, "small", t("intro"));
		add(main, "b", t("modeLabel"));
		const mode = add(main, "select");
		mode.setAttribute("aria-label", t("modeLabel"));
		for (const k of ["replies", "history", "off"] as const)
			add(mode, "option", t(k)).value = k;
		mode.value =
			v.enabled === false
				? "off"
				: first || v.replyOnly === true
					? "replies"
					: "history";
		add(main, "p", t("warning"));
		const options = add(main, "div");
		options.className = "qn-options";
		const preferences = add(options, "details");
		const summary = add(preferences, "summary", t("sharing") + " ");
		const count = add(summary, "span");
		count.setAttribute("aria-live", "polite");
		const boxes = sharingKeys.map((key) => {
			const label = add(preferences, "label"),
				box = add(label, "input");
			box.type = "checkbox";
			box.checked = !first && v[key] === true;
			add(label, "span", t(key));
			return { key, box };
		});
		const toggleAll = add(options, "button");
		toggleAll.type = "button";
		function update() {
			const selected = boxes.filter((x) => x.box.checked).length;
			count.textContent = selected + " / " + boxes.length;
			toggleAll.textContent = t(
				selected === boxes.length ? "deselectAll" : "selectAll",
			);
		}
		preferences.onchange = update;
		toggleAll.onclick = () => {
			const select = boxes.some(({ box }) => !box.checked);
			for (const { box } of boxes) box.checked = select;
			update();
		};
		update();
		add(main, "small", t("note"));
		const error = add(main, "div");
		error.setAttribute("role", "alert");
		const footer = add(d, "footer");
		if (first) add(footer, "small", t("firstClose"));
		const confirm = add(footer, "button", t("saveGuide"));
		let saving = false;
		async function save(disable = false) {
			if (saving || dialog !== d) return;
			saving = true;
			const controls = [
				close,
				mode,
				toggleAll,
				confirm,
				...boxes.map((x) => x.box),
			];
			for (const el of controls) el.disabled = true;
			const ops: Operation[] = [];
			function set(key: keyof Preferences, value: boolean) {
				ops.push({ op: "set", path: [key], value });
			}
			set("enabled", !disable && mode.value !== "off");
			set(
				"replyOnly",
				mode.value === "off" ? v?.replyOnly === true : mode.value === "replies",
			);
			for (const { key, box } of boxes) set(key, !disable && box.checked);
			set("setupV1", true);
			try {
				const now = form.getSnapshot();
				if (
					now.writable &&
					now.status === "ready" &&
					now.revision === rev &&
					(await form.mutate(ops, rev))
				) {
					if (dialog === d) remove();
					return;
				}
			} catch {
				/* 保持草稿可见，不把失败写入当成已确认。 */
			}
			saving = false;
			for (const el of controls) el.disabled = false;
			update();
			error.textContent = t("guideFailed");
			error.scrollIntoView?.({ block: "nearest" });
		}
		function dismiss() {
			if (saving) return;
			if (first && !error.textContent) void save(true);
			else remove();
		}
		close.onclick = dismiss;
		d.oncancel = (e) => {
			e.preventDefault();
			dismiss();
		};

		confirm.onclick = () => void save(false);
		document.body.append(d);
		dialog = d;
		openedRevision = rev;
		d.showModal();
	}
	function ready() {
		return !document.hidden && document.hasFocus();
	}
	async function check() {
		if (disposed || checked || checking || dialog || !ready()) return;
		const s = form.getSnapshot();
		if (
			s.status !== "ready" ||
			!s.writable ||
			!s.value ||
			s.value.setupV1 === true
		)
			return;
		checking = true;
		try {
			const first = await inspect();
			if (disposed || !ready() || form.getSnapshot().revision !== s.revision)
				return;
			checked = true;
			if (first && form.getSnapshot().value?.setupV1 !== true) show(true);
		} catch {
			/* 服务暂不可用时等下次聚焦。 */
		} finally {
			checking = false;
		}
	}
	const unsubscribe = form.subscribe(() => {
		const now = form.getSnapshot();
		if (
			dialog &&
			(now.revision !== openedRevision ||
				now.status !== "ready" ||
				!now.writable)
		)
			remove();
		void check();
	});

	window.addEventListener("focus", check);
	document.addEventListener("visibilitychange", check);
	void check();
	return {
		show,
		dispose() {
			disposed = true;
			unsubscribe();
			window.removeEventListener("focus", check);
			document.removeEventListener("visibilitychange", check);
			remove();
		},
	};
}
