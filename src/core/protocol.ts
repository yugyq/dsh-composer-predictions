import type { StreamChunk } from "@deepseek-ai/dsh-llm";

// undefined 表示协议错误，null 表示模型明确不给建议。
export function parseSuggestion(raw: string): string | null | undefined {
	const s = raw.trim();
	const body =
		/^\x60{3}(?:json)?[ \t]*\r?\n([\s\S]*?)\r?\n\x60{3}$/i.exec(s)?.[1] ?? s;
	let obj: unknown;
	try {
		obj = JSON.parse(body);
	} catch {
		return;
	}
	if (
		!obj ||
		typeof obj !== "object" ||
		Object.keys(obj).length !== 1 ||
		!Object.hasOwn(obj, "suggestion") ||
		!("suggestion" in obj)
	)
		return;
	// JSON.parse 会覆盖同名键。单字段协议中，字符串外不允许出现逗号。
	if (body.replace(/"(?:[^"\\]|\\.)*"/g, "").includes(",")) return;
	const value = obj.suggestion;
	if (value === null) return null;
	if (typeof value !== "string" || !value.trim() || [...value].length > 240)
		return;
	if (
		// Cc 覆盖 C0、DEL 和 C1。协议单独允许水平制表符。
		/(?!\t)[\p{Cc}\u2028-\u202e\u2066-\u2069\p{Cs}]/u.test(value) ||
		/^[\s\p{Default_Ignorable_Code_Point}]+$/u.test(value)
	)
		return;
	return value;
}

export class ResponseReader {
	private blocks = new Map<number, string>();
	private stopped = false;
	private invalid = false;
	push(c: StreamChunk) {
		if (this.invalid) return false;
		if (
			(c.type === "block-start" && c.blockType === "tool-call") ||
			c.type === "tool-call-delta" ||
			(c.type === "block-end" && c.block.type === "tool-call") ||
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
			);
	}
}
