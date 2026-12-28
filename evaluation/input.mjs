// 只读对话，不导入评审依据。文本样本借用正式快照函数追加冻结指令。
import { readFileSync } from "node:fs";
import { snapshot } from "../src/host/request.ts";
const rows = readFileSync(new URL("v1/dialogs.jsonl", import.meta.url), "utf8")
	.trimEnd()
	.split(/\r?\n/)
	.map((line) => JSON.parse(line));
export function inputFor(id) {
	const row = rows.find((x) => x.id === id);
	if (!row) throw Error("Unknown sample");
	const messages = row.messages.map(({ role, content }, i) => ({
		id: String(i),
		role,
		content: [{ type: "text", text: content }],
	}));
	const agent = {
		model: { current: () => ({ provider: "offline", model: "text" }) },
		session: {
			requestHeader: () => undefined,
			deriveMessages: () => messages,
			toolHistory: () => undefined,
		},
	};
	const result = snapshot(agent, new Set(messages.slice(-2).map((m) => m.id)));
	if (!result) throw Error("Missing latest turn");
	return result.messages.map(({ role, content }) => ({ role, content }));
}
