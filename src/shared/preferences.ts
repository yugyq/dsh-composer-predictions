export type Route = { provider: string; model: string };
export type Preferences = { enabled?: boolean; replyOnly?: boolean };
export const bundleKey = "dsh-composer-quill-next";
export const configId = "composer-quill-next";
export const legacyName = "dsh-composer-quill";
export function validRoute(r: Route | undefined): r is Route {
	return (
		typeof r?.provider === "string" &&
		!!r.provider.trim() &&
		typeof r.model === "string" &&
		!!r.model.trim()
	);
}
export type Operation = { op: "set"; path: string[]; value: boolean };
