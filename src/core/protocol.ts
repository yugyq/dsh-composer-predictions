import type { StreamChunk } from "@deepseek-ai/dsh-llm";

export const maxOutputTokens = 4096;
export type ProtocolIssue = "truncated" | "json" | "body" | "tool" | "ending";
// undefined 表示协议错误，null 表示模型明确不给建议。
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
		Object.keys(obj).length !== 1 ||
		!Object.hasOwn(obj, "suggestion") ||
		!("suggestion" in obj)
	)
		return reject("json");
	// JSON.parse 会覆盖同名键。单字段协议中，字符串外不允许出现逗号。
	if (body.replace(/"(?:[^"\\]|\\.)*"/g, "").includes(","))
		return reject("json");
	const value = obj.suggestion;
	if (value === null) return null;
	if (typeof value !== "string") return reject("json");
	if (!value.trim() || [...value].length > 240) return reject("body");
	if (
		// Cc 覆盖 C0、DEL 和 C1。协议单独允许水平制表符。
		/(?!\t)[\p{Cc}\u2028-\u202e\u2066-\u2069\p{Cs}]/u.test(value) ||
		/^[\s\p{Default_Ignorable_Code_Point}]+$/u.test(value)
	)
		return reject("body");
	return value;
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
