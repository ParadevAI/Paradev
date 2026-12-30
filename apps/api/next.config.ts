import { join } from "node:path";
import { withSentryConfig } from "@sentry/nextjs";
import { config as dotenvConfig } from "dotenv";
import type { NextConfig } from "next";
import { withWorkflow } from "workflow/next";

if (process.env.NODE_ENV !== "production") {
	dotenvConfig({
		path: join(process.cwd(), "../../.env"),
		override: true,
		quiet: true,
	});
}

const config: NextConfig = {
	reactCompiler: true,
	typescript: { ignoreBuildErrors: true },
	// The Dev skill store reads first-party plugin trees by a runtime path,
	// which the tracer cannot follow.
	outputFileTracingIncludes: { "/*": ["../../plugins/**/*"] },
	turbopack: {
		rules: {
			// pdev names QuickJS's wasm only for code mode, which Devs do not run; the bundler cannot compile it.
			"*.wasm": [{ condition: { path: /quickjs-wasi/ }, type: "asset" }],
			// withWorkflow replaces the "*.js" rule, so this rule needs a key of its own.
			"{env-api-keys,chunk-*}.js": {
				condition: { content: /dynamicImport\(NODE_FS_SPECIFIER\)/ },
				loaders: [join(process.cwd(), "node-builtin-imports-loader.cjs")],
			},
		},
	},
	// Compiles @lingui/core/macro, reached through @superset/shared, at build
	// time. Version must stay in lockstep with @lingui/core.
	experimental: {
		swcPlugins: [["@lingui/swc-plugin", {}]],
	},
};

export default withSentryConfig(withWorkflow(config), {
	org: "superset-sh",
	project: "api",
	silent: !process.env.CI,
	authToken: process.env.SENTRY_AUTH_TOKEN,
	widenClientFileUpload: true,
	tunnelRoute: "/monitoring",
	disableLogger: true,
	automaticVercelMonitors: true,
});
