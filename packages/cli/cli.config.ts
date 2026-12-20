import { boolean, defineConfig, string } from "@superset/cli-framework";
import { CANONICAL_URLS } from "@superset/shared/constants";
import { readPublicEnv } from "@superset/shared/public-env";
import pkg from "./package.json" with { type: "json" };

const VERSION = pkg.version;

export default defineConfig({
	name: "paradev",
	version: VERSION,
	commandsDir: "./src/commands",
	outfile: "./dist/superset",
	plugins: "./cli.plugins.ts",
	define: {
		"process.env.SUPERSET_VERSION": JSON.stringify(VERSION),
		"process.env.SUPERSET_CLI_CHANNEL": JSON.stringify(
			process.env.SUPERSET_CLI_CHANNEL ?? "standalone",
		),
		"process.env.NEXT_PUBLIC_ROOT_DOMAIN": JSON.stringify(
			process.env.NEXT_PUBLIC_ROOT_DOMAIN || "paradev.com",
		),
	},
	globals: {
		json: boolean().desc("Output as JSON (auto-on under CI/agent envs)"),
		quiet: boolean().desc("Output IDs only"),
		fields: string().desc(
			"Comma-separated keys to keep in each JSON row, e.g. id,name,branch (implies --json)",
		),
		apiKey: string()
			.env("SUPERSET_API_KEY")
			.desc(
				"Use a Paradev API key (sk_live_…) instead of OAuth login. $PARADEV_API_KEY also works",
			),
	},
	audiences: () =>
		process.env.SUPERSET_CLI_AUDIENCE === "internal" ||
		readPublicEnv("SANDBOX_WORKSPACE_ID")
			? ["internal", "public"]
			: ["public"],
	sandbox: () => Boolean(readPublicEnv("SANDBOX_WORKSPACE_ID")),
	help: {
		tagline: "Command your fleet of coding agents from any shell.",
		docsUrl: `${CANONICAL_URLS.DOCS}/cli/getting-started`,
		tip: "`superset` still works as an alias for `paradev`. Agents in Paradev terminals already have both on PATH — tell them to use it.",
		sections: [
			{
				title: "Workspaces & agents",
				commands: [
					"workspaces",
					"worktrees",
					"environments",
					"sessions",
					"agents",
					"terminals",
					"panes",
					"ports",
					"snapshot",
					"scripts",
				],
			},
			{ title: "Tasks & automations", commands: ["tasks", "automations"] },
			{ title: "Pages", commands: ["pages"] },
			{
				title: "Plugins",
				commands: ["plugins", "mcp", "skills"],
			},
			{
				title: "Hosts & projects",
				commands: ["hosts", "projects", "start", "status", "stop"],
			},
			{
				title: "Account & app",
				commands: [
					"auth",
					"connections",
					"integrations",
					"organization",
					"settings",
					"update",
					"feedback",
				],
			},
			{
				title: "Shell & tooling",
				commands: ["completion", "schema", "config"],
			},
		],
		examples: [
			{
				cmd: 'paradev ws create --local --project <id> --name fix-tests --branch fix-tests --agent claude --prompt "fix the flaky tests"',
				desc: "Spin up an isolated workspace and put an agent to work",
			},
			{
				cmd: "paradev terminals read --local --workspace <id> --terminal <id>",
				desc: "Peek at what an agent is doing right now",
			},
			{
				cmd: 'paradev automations create --name nightly-audit --local --project <id> --rrule "FREQ=DAILY" --prompt "audit deps"',
				desc: "Schedule a recurring agent run",
			},
		],
	},
});
