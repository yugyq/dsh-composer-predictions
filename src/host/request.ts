import { failureOf, type Outcome, type Usage } from "../core/demand.ts";
import { validRoute, type Route } from "../shared/preferences.ts";
import type { Context } from "@deepseek-ai/cordis";
import type { Agent } from "@deepseek-ai/dsh-agent";
import type {} from "@deepseek-ai/dsh-llm";
import { prompt } from "../core/prompt.ts";
import { ResponseReader } from "../core/protocol.ts";

// 同步获取同一会话的投影。只挑选调用所需字段，不沿用主会话采样配置。
export function snapshot(
	a: Agent,
	latest: ReadonlySet<string>,
	selected?: Route,
) {
	const s = a.session;
	const header = s.requestHeader();
	const route = selected ?? a.model.current() ?? header?.config;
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
		route: { provider: route.provider, model: route.model },
		messages,
		toolHistory,
		...(tools ? { tools: [...tools] } : {}),
	};
}
export function modelOf(a: Agent, selected?: Route) {
	const route =
		selected ?? a.model.current() ?? a.session.requestHeader()?.config;
	if (validRoute(route))
		return { model: route.model, provider: route.provider };
	return;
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
export async function predict(
	ctx: Context,
	a: Agent,
	signal: AbortSignal,
	latest: ReadonlySet<string>,
	valid: () => boolean,
	selected?: Route,
	onUsage?: (usage: Usage) => void,
): Promise<Outcome | undefined> {
	try {
		const input = snapshot(a, latest, selected);
		if (!input || !valid() || signal.aborted) return;
		const { route, ...history } = input;
		const prepared = await ctx.llm.prepareCall(
			{ ...route, maxTokens: 1024 },
			signal,
			(controls, info) => {
				const effort = info.reasoning?.efforts[0]?.id;
				return effort ? { ...controls, reasoningEffort: effort } : controls;
			},
		);
		if (signal.aborted || !valid()) return;
		if (!latestSupported(input.messages, latest, prepared.inputModalities))
			return;
		const reader = new ResponseReader();
		// 只走独立模型流，不进入 Agent 循环。请求发出后切换窗口不再中止。
		for await (const chunk of prepared.stream({
			...prepared.config,
			...history,
			signal,
		})) {
			if (signal.aborted) return;
			if (chunk.type === "usage")
				onUsage?.({
					inputTokens: chunk.usage.inputTokens,
					outputTokens: chunk.usage.outputTokens,
				});
			if (
				chunk.type === "finish" &&
				(chunk.reason.kind === "error" || chunk.reason.kind === "aborted")
			)
				return failureOf(chunk.reason);
			if (!reader.push(chunk)) return { kind: "protocol" };
		}
		if (signal.aborted) return;
		const value = reader.result();
		return value === undefined
			? { kind: "protocol" }
			: value === null
				? { kind: "empty" }
				: { kind: "ready", text: value };
	} catch (error) {
		if (signal.aborted) return;
		ctx.logger.warn("Prediction request failed");
		return failureOf(error);
	}
}
