import type { StreamChunk } from "@deepseek-ai/dsh-llm";

export const maxOutputTokens = 4096;
export type ProtocolIssue = "truncated" | "json" | "body" | "tool" | "ending";
// 输入已经通过 JSON.parse。逐个跳过字符串，避免漏掉转义键或误判嵌套字段。
function duplicateSuggestion(body: string) {
	let depth = 0;
	let seen = false;
	for (const [token] of body.matchAll(/"(?:[^"\\]|\\.)*"\s*:?|[{}[\]]/g)) {
		if (token === "{" || token === "[") depth++;
		else if (token === "}" || token === "]") depth--;
		else if (
			depth === 1 &&
			token.endsWith(":") &&
			JSON.parse(token.slice(0, -1)) === "suggestion"
		) {
			if (seen) return true;
			seen = true;
		}
	}
	return false;
}

// undefined 表示协议错误，null 表示无建议。
export function parseSuggestion(
	raw: string,
	fail?: (issue: ProtocolIssue) => void,
): string | null | undefined {
	const reject = (issue: ProtocolIssue) => {
		fail?.(issue);
		return undefined;
	};
	const s = raw.trim();
	const body =
		/^\x60{3}(?:json)?[ \t]*\r?\n([\s\S]*?)\r?\n\x60{3}$/i.exec(s)?.[1] ?? s;
	let obj: unknown;
	try {
		obj = JSON.parse(body);
	} catch {
		return reject("json");
	}
	if (
		!obj ||
		typeof obj !== "object" ||
		Array.isArray(obj) ||
		!Object.hasOwn(obj, "suggestion") ||
		!("suggestion" in obj)
	)
		return reject("json");
	if (duplicateSuggestion(body)) return reject("json");
	const value = obj.suggestion;
	if (value === null) return null;
	if (typeof value !== "string") return reject("json");

	if (
		// Cc 覆盖 C0、DEL 和 C1。协议单独允许水平制表符。
		/(?!\t)[\p{Cc}\u2028-\u202e\u2066-\u2069\p{Cs}]/u.test(value)
	)
		return reject("body");
	const text = value.trim();
	if (!text) return null;
	if (
		[...text].length > 240 ||
		/^[\s\p{Default_Ignorable_Code_Point}]+$/u.test(value)
	)
		return reject("body");
	return text;
}

export class ResponseReader {
	private blocks = new Map<number, string>();
	private stopped = false;
	private invalid = false;
	issue: ProtocolIssue = "ending";
	reduced = false;
	push(c: StreamChunk) {
		if (this.invalid) return false;
		if (
			(c.type === "block-start" && c.blockType === "tool-call") ||
			c.type === "tool-call-delta" ||
			(c.type === "block-end" && c.block.type === "tool-call") ||
			(c.type === "finish" && c.reason.kind === "tool-calls")
		)
			this.issue = "tool";
		else if (
			!this.stopped &&
			c.type === "finish" &&
			c.reason.kind === "max-tokens"
		) {
			this.issue = "truncated";
			this.reduced =
				c.reason.maxTokens !== undefined &&
				c.reason.maxTokens < maxOutputTokens;
		}
		if (
			this.issue !== "ending" ||
			(c.type === "finish" && c.reason.kind !== "stop") ||
			(this.stopped &&
				["text-delta", "block-start", "block-end", "finish"].includes(c.type))
		) {
			this.invalid = true;
			this.blocks.clear();
			return false;
		}
		switch (c.type) {
			case "text-delta":
				this.blocks.set(c.index, (this.blocks.get(c.index) ?? "") + c.text);
				break;
			case "block-end":
				if (c.block.type === "text") this.blocks.set(c.index, c.block.text);
				break;
			case "finish":
				this.stopped = true;
		}
		return true;
	}
	result() {
		if (!this.invalid && this.stopped)
			return parseSuggestion(
				[...this.blocks]
					.sort(([a], [b]) => a - b)
					.map(([, s]) => s)
					.join(""),
				(issue) => {
					this.issue = issue;
				},
			);
	}
}
