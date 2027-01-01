import { registerSettings, type SettingsHost } from "./settings.ts";
import {
	createElement as h,
	useLayoutEffect,
	useRef,
	useState,
	type ComponentType,
} from "react";
import type { ClientRemote } from "@deepseek-ai/dsh-api-gateway/client";
import type { RemoteStreamHandle } from "@deepseek-ai/dsh-typert-protocol";
import {
	remoteInfo,
	type Request,
	type Frame,
	type Command,
	type Overview,
	type Action,
} from "../shared/contract.ts";

import type {
	InputPlaceholderOwnerProps,
	InputActions,
	InputState,
} from "@deepseek-ai/dsh-client-ui-conversation/client";
import type { KindOptions } from "@deepseek-ai/dsh-client-ui-slots/client";
type Stream = RemoteStreamHandle<Frame, Action>;
type Input = InputPlaceholderOwnerProps & {
	inputActions: Pick<InputActions, "captureInsertion" | "insertText">;
	useInput<T>(select: (v: InputState) => T): T;
};
type SlotEntry =
	| ({ name: typeof placeholder } & KindOptions<
			typeof placeholder,
			never,
			true
	  >)
	| ({ name: typeof overlay } & KindOptions<typeof overlay, never>);
interface Client {
	remote: ClientRemote;
	get(name: "remote:composerQuillNext"):
		| {
				watch(req: Request, signal: AbortSignal): Stream;
				manage(
					op: Command,
				): Promise<{ ok: true; value: Overview } | { ok: false }>;
				availability(): Promise<
					| { ok: true; value: import("../shared/contract.ts").Availability }
					| { ok: false }
				>;
		  }
		| undefined;
	slots: {
		inject(name: string, init: () => () => void): void;
		register<P>(config: SlotEntry, component: ComponentType<P>): () => void;
	};
}
export const inject = ["slots", "sessions", "remote", "locale", "configForms"];
const overlay = "conversation.input.overlay";
const placeholder = "conversation.input.placeholder";

export function apply(ctx: Client & SettingsHost) {
	// 当前插件自建的命名空间在挂载完成后才存在，不能作为自身启动依赖。
	const mounted = ctx.remote
		.$mount(remoteInfo)
		.then(() => ctx.get("remote:composerQuillNext"))
		.catch(() => undefined);
	registerSettings(ctx, mounted);
	// $mount 通过调用方 Context 的 effect 自动释放。
	// biome-ignore lint/correctness/noComponentHookFactories: apply 是每次插件挂载的注册入口，不在 React 渲染过程中执行。
	function Anchor(input: Input) {
		return h(Editor, { ...input, key: input.sessionId });
	}
	// biome-ignore lint/correctness/noComponentHookFactories: 组件只在宿主挂载时创建一次，闭包隔离每个客户端的订阅状态。
	function Editor({ sessionId, useInput, inputActions }: Input) {
		const anchor = useRef<HTMLSpanElement>(null);
		const stream = useRef<Stream | null>(null);
		const [frame, setFrame] = useState<Frame | null>(null);
		// React 尚未提交下一帧时，快捷键也必须看见最新输入和建议状态。
		const composing = useRef(false);
		const pasting = useRef(false);
		const latest = useRef<Frame | null>(null);
		const [busy, setBusy] = useState(false);
		const [visible, setVisible] = useState(!document.hidden);
		const empty = useInput(
			(s) =>
				s.phase === "plain" &&
				!s.draft &&
				!s.attachmentIds.length &&
				!s.occurrences.length,
		);
		const rev = useInput((s) => s.draftRev);
		const eligible = useRef(false);
		const emptyComposer = useRef(empty);
		useLayoutEffect(() => {
			emptyComposer.current = empty;
		}, [empty]);
		const submitting = useInput(
			(s) => s.phase === "sending" || s.queue.length > 0,
		);
		const blocked = useRef(false);
		const restart = useRef<(() => void) | undefined>(undefined);
		const ready = visible && empty && !busy && !submitting;
		useLayoutEffect(() => {
			const card = anchor.current?.closest<HTMLElement>("[data-composer-card]");
			if (!card || card.dataset.composerSession !== String(sessionId)) return;
			let active = true;
			let pasteFrame = 0;
			const start = (e: Event) => {
				// 输入法可能在 beforeinput 前写入组合占位符。以开始组字时的空框和快照为准。
				typing(e);
				composing.current = true;
				setBusy(true);
			};
			const end = () => {
				composing.current = false;
				setBusy(pasting.current);
			};
			const paste = () => {
				cancelAnimationFrame(pasteFrame);
				pasting.current = true;
				setBusy(true);
				pasteFrame = requestAnimationFrame(() => {
					pasting.current = false;
					setBusy(composing.current);
				});
			};
			// 只传任务标识和先后顺序，不读输入内容。跳过粘贴、撤销和程序插入。
			let pendingId: string | undefined;
			const typing = (e: Event) => {
				const f = latest.current;
				if (
					(e.type !== "compositionstart" &&
						(!(e instanceof window.InputEvent) ||
							!["insertText", "insertCompositionText"].includes(
								e.inputType,
							))) ||
					!(e.target instanceof HTMLElement) ||
					!e.target.matches('[data-input-scroll] [contenteditable="true"]') ||
					!emptyComposer.current ||
					blocked.current ||
					document.hidden ||
					pasting.current ||
					!f?.id ||
					pendingId !== f.id
				)
					return;
				try {
					stream.current?.send({ typing: f.id, arrived: f.text !== null });
					pendingId = undefined;
				} catch {
					/* 统计不能干扰输入 */
				}
			};
			const visibility = () => setVisible(!document.hidden);
			document.addEventListener("visibilitychange", visibility);
			card.addEventListener("beforeinput", typing, true);
			card.addEventListener("compositionstart", start, true);
			card.addEventListener("compositionend", end, true);
			card.addEventListener("paste", paste, true);
			let dispose: (() => void) | undefined;
			async function watch() {
				const service = await mounted;
				if (!service || !active) return;
				const clear = () => {
					if (!active) return;
					pendingId = undefined;
					latest.current = null;
					stream.current = null;
					setFrame(null);
				};
				// 正常收到过状态后意外结束，每次挂载仅允许一次原生恢复。权限错误不会进入 ended。
				let recovered = false;
				const connection = ctx.remote.$stream<Frame>({
					name: "composerQuillNext",
					open(signal) {
						const handle = service.watch({ sessionId }, signal);
						stream.current = handle;
						signal.addEventListener(
							"abort",
							() => {
								if (stream.current === handle) clear();
							},
							{ once: true },
						);
						handle.send({ eligible: eligible.current });
						return handle;
					},
					carrierFailed: clear,
					ended: (accepted) => {
						const error = new Error("Prediction stream closed");
						if (!active || !accepted || recovered) return error;
						recovered = true;
						return Object.assign(error, { code: "gateway/carrier-lost" });
					},
				});
				restart.current = () => connection.restart();
				dispose = () => {
					restart.current = undefined;
					void connection.dispose().catch(() => {});
				};
				try {
					for await (const item of connection) {
						if (!active) break;
						if (item.signal.aborted) continue;
						item.accept();
						if (blocked.current) continue;
						const value = item.value;
						if (value.text === null) pendingId = value.id;
						latest.current = value;
						setFrame(value);
					}
				} finally {
					clear();
				}
			}
			void watch().catch(() => {
				if (active) setFrame(null);
			});
			return () => {
				active = false;
				dispose?.();
				stream.current = null;
				latest.current = null;
				composing.current = false;
				pasting.current = false;
				cancelAnimationFrame(pasteFrame);
				document.removeEventListener("visibilitychange", visibility);
				card.removeEventListener("beforeinput", typing, true);
				card.removeEventListener("compositionstart", start, true);
				card.removeEventListener("compositionend", end, true);
				card.removeEventListener("paste", paste, true);
			};
		}, [sessionId]);
		useLayoutEffect(() => {
			eligible.current = ready;
			const resume = blocked.current && !submitting;
			blocked.current = submitting;
			if (submitting) {
				latest.current = null;
				setFrame(null);
			}
			// 提交结束时隔离旧下行帧。失败或撤回后也只接受 Host 重新确认的快照。
			if (resume && restart.current) {
				restart.current();
				return;
			}
			try {
				stream.current?.send({ eligible: ready });
			} catch {
				setFrame(null);
			}
		}, [ready, submitting]);
		useLayoutEffect(() => {
			if (!ready || !frame?.text || latest.current !== frame) return;
			const { id, text } = frame;
			const card = anchor.current?.closest<HTMLElement>("[data-composer-card]");
			if (!card || card.dataset.composerSession !== String(sessionId)) return;
			const unregister = ctx.slots.register(
				{
					name: placeholder,
					priority: -100,
					select: (o) => (o.sessionId === sessionId ? true : null),
				},
				() => h("span", { "data-prediction": id }, text),
			);
			// 占位符真的挂载后才计展示，不把 Host 发出快照等同于展示。
			const painted = () =>
				card.querySelector<HTMLElement>(
					"[data-composer-placeholder] [data-prediction]",
				)?.dataset.prediction === id;
			const shown = () => {
				if (!document.hidden && latest.current === frame && painted()) {
					try {
						stream.current?.send({ shown: id });
					} catch {
						/* 统计不影响输入 */
					}
					return true;
				}
				return false;
			};
			const observer = new window.MutationObserver(() => {
				if (shown()) observer.disconnect();
			});
			if (!shown())
				observer.observe(card, {
					childList: true,
					subtree: true,
					attributes: true,
					attributeFilter: ["data-prediction"],
				});
			const key = (e: KeyboardEvent) => {
				const ed = e.target;
				if (
					!(ed instanceof HTMLElement) ||
					ed !== document.activeElement ||
					!ed.matches('[data-input-scroll] [contenteditable="true"]') ||
					ed.textContent ||
					!stream.current ||
					latest.current !== frame ||
					composing.current ||
					pasting.current ||
					!card.isConnected ||
					card.dataset.composerSession !== String(sessionId) ||
					document.hidden ||
					e.isComposing ||
					e.keyCode === 229 ||
					e.defaultPrevented ||
					e.repeat ||
					e.altKey ||
					e.ctrlKey ||
					e.metaKey ||
					e.shiftKey ||
					!["Tab", "ArrowRight"].includes(e.key) ||
					ed.getAttribute("aria-expanded") === "true" ||
					document.querySelector(
						'[role="menu"]:not([hidden]),[role="listbox"]:not([hidden]),[aria-modal="true"]',
					) ||
					card.querySelector<HTMLElement>(
						"[data-composer-placeholder] [data-prediction]",
					)?.dataset.prediction !== id
				)
					return;
				const span = inputActions.captureInsertion();
				if (
					span.draftRev !== rev ||
					span.start ||
					span.end ||
					!inputActions.insertText(text, span)
				)
					return;
				try {
					stream.current?.send({ accepted: id });
				} catch {
					/* 已写入编辑器的内容不回滚 */
				}
				e.preventDefault();
				e.stopPropagation();
			};
			card.addEventListener("keydown", key, true);
			return () => {
				observer.disconnect();
				card.removeEventListener("keydown", key, true);
				unregister();
			};
		}, [ready, frame, sessionId, rev, inputActions]);
		return h("span", { ref: anchor, hidden: true });
	}
	ctx.slots.inject(overlay, () =>
		ctx.slots.register(
			{ name: overlay, id: "composer-quill-next", order: 90 },
			Anchor,
		),
	);
}
