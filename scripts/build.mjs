import { build } from "esbuild";
const output = process.env.DSH_OFFLINE_BUILD
	? `${process.env.DSH_OFFLINE_BUILD}/dist`
	: "dist";
const common = {
	bundle: true,
	logLevel: "info",
	target: "es2023",
	minify: true,
};
await build({
	...common,
	entryPoints: ["src/index.ts", "src/typert.ts"],
	outdir: output,
	platform: "node",
	format: "esm",
	external: ["@deepseek-ai/cordis", "@deepseek-ai/schemastery"],
});
await build({
	...common,
	entryPoints: ["src/client/index.ts"],
	outfile: `${output}/client.js`,
	platform: "browser",
	format: "cjs",
	external: ["react"],
	banner: {
		js: "window.__ModuleLoader__.load({id:'dsh-composer-predictions',factory(require){const module={exports:{}};const exports=module.exports;",
	},
	footer: { js: "return module.exports;}});" },
});
