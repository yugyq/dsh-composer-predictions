import type { Context } from "@deepseek-ai/cordis";
import type { Agent } from "@deepseek-ai/dsh-agent";
import { failureOf, type Outcome, type Usage } from "../core/demand.ts";
import { prompt } from "../core/prompt.ts";
import { maxOutputTokens, ResponseReader } from "../core/protocol.ts";
import { validRoute } from "../shared/preferences.ts";
import type { Anchor } from "./context.ts";

// 同步获取同一会话的投影。只挑选调用所需字段，不沿用主会话采样配置。
export function snapshot(
	a: Agent,
	latest: ReadonlySet<string>,
	selected = modelOf(a),
) {
	const s = a.session;
	const header = s.requestHeader();
	const route = selected;
	if (!validRoute(route)) return;
	const history = s.deriveMessages();
	if (
		!history.some(
			(m) =>
				(m.role === "user" || m.role === "assistant") &&
				latest.has(m.id) &&
				m.content.some((b) =>
					b.type === "text"
						? !!b.text.trim()
						: b.type === "image" || b.type === "file",
				),
		)
	)
		return;
	const messages = [
		...history,
		{
			role: "user" as const,
			content: [{ type: "text" as const, text: prompt }],
		},
	];
	const toolHistory = s.toolHistory();
	const tools = header?.tools;
	return {
		route,
		messages,
		toolHistory,
		...(tools ? { tools: [...tools] } : {}),
	};
}
export function modelOf(a: Agent, anchor?: Anchor) {
	const route = a.session.requestHeader()?.config;
	if (
		!validRoute(route) ||
		(anchor &&
			(route.provider !== anchor.provider || route.model !== anchor.model))
	)
		return;
	return {
		provider: route.provider,
		model: route.model,
		...(route.reasoningEffort !== undefined
			? { reasoningEffort: route.reasoningEffort }
			: {}),
	};
}
// 复用准备阶段的能力信息。DSH 未声明文件模态，文件仍交由原生适配。
export function latestSupported(
	messages: readonly {
		role: string;
		id?: string;
		content: readonly { type: string; text?: string }[];
	}[],
	latest: ReadonlySet<string>,
	modalities?: readonly string[],
) {
	return messages.some(
		(m) =>
			m.id !== undefined &&
			latest.has(m.id) &&
			(m.role === "assistant" || m.role === "user") &&
			m.content.some((b) =>
				b.type === "text"
					? !!b.text?.trim()
					: b.type === "file" ||
						(b.type === "image" && !!modalities?.includes("image")),
			),
	);
}
export function acceptsEffort(
	effort: string | undefined,
	reasoning?: { efforts: readonly { id: string }[] },
) {
	return reasoning
		? effort !== undefined && reasoning.efforts.some((e) => e.id === effort)
		: effort === undefined;
}
export async function predict(
	ctx: Context,
	a: Agent,
	signal: AbortSignal,
	latest: ReadonlySet<string>,
	valid: () => boolean,
	selected: NonNullable<ReturnType<typeof modelOf>>,
	onUsage: (usage: Usage) => void,
	onSend: () => void,
): Promise<Outcome | undefined> {
	try {
		const input = snapshot(a, latest, selected);
		if (!input || !valid() || signal.aborted) return;
		const { route, ...history } = input;
		let compatible = false;
		const prepared = await ctx.llm.prepareCall(
			{ ...route, maxTokens: maxOutputTokens },
			signal,
			(controls, info) => {
				compatible = acceptsEffort(route.reasoningEffort, info.reasoning);
				return controls;
			},
		);
		if (signal.aborted || !valid()) return;
		const actual = prepared.config;
		if (
			!compatible ||
			actual.provider !== route.provider ||
			actual.model !== route.model ||
			actual.maxTokens !== maxOutputTokens ||
			actual.reasoningEffort !== route.reasoningEffort
		)
			return { kind: "config" };
		if (!latestSupported(input.messages, latest, prepared.inputModalities))
			return;
		const reader = new ResponseReader();
		const protocol = () => ({
			kind: "protocol" as const,
			issue: reader.issue,
			reduced: reader.reduced,
		});
		// 只走独立模型流，不进入 Agent 循环。请求发出后切换窗口不再中止。
		onSend();
		for await (const chunk of prepared.stream({
			...prepared.config,
			...history,
			signal,
		})) {
			if (signal.aborted) return;
			if (chunk.type === "usage") onUsage(chunk.usage);
			if (
				chunk.type === "finish" &&
				(chunk.reason.kind === "error" || chunk.reason.kind === "aborted")
			)
				return failureOf(chunk.reason);
			if (!reader.push(chunk)) return protocol();
		}
		if (signal.aborted) return;
		const value = reader.result();
		return value === undefined
			? protocol()
			: value === null
				? { kind: "empty" }
				: { kind: "ready", text: value };
	} catch (error) {
		if (signal.aborted) return;
		ctx.logger.warn("Prediction request failed");
		return failureOf(error);
	}
}
