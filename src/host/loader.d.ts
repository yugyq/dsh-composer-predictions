import "@deepseek-ai/cordis";
// 第三方构建只需 Loader 的热更新事件声明。
declare module "@deepseek-ai/cordis" {
	interface Events {
		"loader/volatile-update"(paths: readonly (readonly string[])[]): void;
	}
}
