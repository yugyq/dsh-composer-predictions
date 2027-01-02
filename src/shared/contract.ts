import { createTypertRemoteInfo } from "@deepseek-ai/dsh-typert-protocol/remote-info";
import { z } from "zod";

const request = z.strictObject({ sessionId: z.string().min(1) });
const action = z.union([
	z.strictObject({ eligible: z.boolean() }),
	z.strictObject({ typing: z.string().min(1), arrived: z.boolean() }),
	z.strictObject({ shown: z.string() }),
	z.strictObject({ accepted: z.string() }),
]);
const frame = z.strictObject({ id: z.string(), text: z.string().nullable() });
export type Request = z.infer<typeof request>;
export type Action = z.infer<typeof action>;
export type Frame = z.infer<typeof frame>;
function codec(typeSymbol: string, s: z.ZodType) {
	return {
		mode: "strict" as const,
		typeSymbol,
		create: () => s,
		jsonSchema: z.toJSONSchema(s),
	};
}
const availability = z.enum(["clear", "unknown", "conflict"]);
export type Availability = z.infer<typeof availability>;
const operation = z.enum(["inspect", "clear", "reset"]);
const count = z.number().nonnegative();
const counters = z.strictObject({
	read: count,
	write: count,
	knownInput: count,
	knownRead: count,
	complete: count,
	priced: count,
	charges: z.array(
		z.strictObject({
			currency: z.string(),
			nano: count,
			source: z.enum(["native", "plugin", "api"]),
		}),
	),
	input: count,
	output: count,
	measured: count,
	tasks: count,
});
const diagnostics = z.strictObject({
	truncated: count,
	reduced: count,
	json: count,
	body: count,
	tool: count,
	ending: count,
	successOutput: count,
	failureOutput: count,
});
export const statistics = counters.extend({
	groups: z.array(counters.extend({ provider: z.string(), model: z.string() })),
	cycle: count,
	valid: count,
	shown: count,
	accepted: count,
	feedback: z
		.strictObject({
			exact: count,
			expanded: count,
			different: count,
			skipped: count,
		})
		.optional(),
	failed: count,
	protocol: count,
	diagnostics: diagnostics.optional(),
	timing: z
		.strictObject({
			under2: count,
			under5: count,
			slow: count,
			early: count,
			late: count,
		})
		.optional(),
	elapsed: count,
});
const integer = z.number().int().nonnegative();
const bucket = z.strictObject({
	started: integer,
	calls: integer,
	measured: integer,
	priced: integer,
	cnyNano: integer,
	valid: integer,
	shown: integer,
	accepted: integer,
	typed: integer,
	left: integer,
	canceled: integer,
	timedOut: integer,
});
export const triggers = z.strictObject({ reply: bucket, other: bucket });
const overview = statistics.extend({
	setupRequired: z.boolean().optional(),
	triggers: triggers.optional(),
	latest: z
		.strictObject({
			model: z.string(),
			provider: z.string(),
			at: count,
			elapsed: count,
			result: z.enum([
				"ready",
				"empty",
				"skip",
				"timeout",
				"canceled",
				"temporary",
				"limit",
				"capacity",
				"config",
				"json",
				"body",
				"ending",
				"tool",
				"truncated",
			]),
		})
		.optional(),
	degraded: z.boolean(),
	blocked: z.boolean(),
});
export type Command = z.infer<typeof operation>;
export type Overview = z.infer<typeof overview>;
const command = codec("Command", operation);
const param = codec("Request", request);
export const remoteInfo = createTypertRemoteInfo(
	{
		package: "dsh-composer-quill-next",
		methods: {
			"composerQuillNext/watch": {
				service: "composerQuillNext",
				mode: "stream",
				invocation: { kind: "direct" },
				parameters: [
					{ name: "request", source: "json", codec: param, strictCodec: param },
				],
				uplink: { codec: codec("Action", action) },
				cancellation: { parameter: "signal" },
				result: codec("Frame", frame),
			},
			"composerQuillNext/manage": {
				service: "composerQuillNext",
				invocation: { kind: "direct" },
				parameters: [
					{
						name: "operation",
						source: "json",
						codec: command,
						strictCodec: command,
					},
				],
				result: codec("Overview", overview),
			},
			"composerQuillNext/availability": {
				service: "composerQuillNext",
				invocation: { kind: "direct" },
				parameters: [],
				result: codec("Availability", availability),
			},
		},
	},
	z,
);
