import { describe, expect, it } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildCodexWrapperExecLine } from "./agent-wrappers-claude-codex-opencode";
import { buildClaudeRouterBlock } from "./agent-wrappers-common";

const BIN = "/opt/Para dev/bin/superset";
const PLACEHOLDER = "proxy-injected-see-network-routing";

function home(routerUrl: string): string {
	const dir = mkdtempSync(join(tmpdir(), "superset-router-"));
	mkdirSync(join(dir, "state"));
	writeFileSync(join(dir, "state", "agent-router-claude"), routerUrl);
	return dir;
}

function launch(env: Record<string, string>): Record<string, string> {
	const out = execFileSync(
		"bash",
		[
			"-c",
			`${buildClaudeRouterBlock(BIN, PLACEHOLDER)}printf '%s\\n' "BASE=\${ANTHROPIC_BASE_URL:-}" "AUTH=\${ANTHROPIC_AUTH_TOKEN:-}" "OAUTH=\${CLAUDE_CODE_OAUTH_TOKEN:-}" "HEADERS=\${ANTHROPIC_CUSTOM_HEADERS:-}" "ARGS=\${_superset_claude_args[*]}"`,
		],
		{ env: { PATH: process.env.PATH ?? "", ...env }, encoding: "utf-8" },
	);
	return Object.fromEntries(
		out
			.trim()
			.split("\n")
			.map((line) => [
				line.slice(0, line.indexOf("=")),
				line.slice(line.indexOf("=") + 1),
			]),
	);
}

describe("buildClaudeRouterBlock", () => {
	it("sends Claude Code through the router with a refreshing token helper", () => {
		const result = launch({
			SUPERSET_HOME_DIR: home("https://router.test"),
			SUPERSET_ORGANIZATION_ID: "org-1",
			CLAUDE_CODE_OAUTH_TOKEN: "sk-ant-oat01-local",
		});
		expect(result.BASE).toBe("https://router.test/claude");
		expect(result.OAUTH).toBe("");
		expect(result.HEADERS).toBe("x-superset-organization-id: org-1");
		expect(JSON.parse(result.ARGS?.replace(/^--settings /, "") ?? "")).toEqual({
			apiKeyHelper: `'${BIN}' auth token`,
		});
	});

	it("uses the placeholder in a box, where the firewall adds the credential", () => {
		const result = launch({
			SUPERSET_HOME_DIR: home("https://router.test"),
			IS_SANDBOX: "1",
		});
		expect(result.AUTH).toBe(PLACEHOLDER);
		expect(result.ARGS).toBe("");
	});

	it("keeps the local profile when the person has no router account", () => {
		const result = launch({
			SUPERSET_HOME_DIR: home(""),
			CLAUDE_CODE_OAUTH_TOKEN: "sk-ant-oat01-local",
		});
		expect(result.BASE).toBe("");
		expect(result.OAUTH).toBe("sk-ant-oat01-local");
	});

	it("keeps a base URL the user exported", () => {
		const result = launch({
			SUPERSET_HOME_DIR: home("https://router.test"),
			ANTHROPIC_BASE_URL: "https://my-proxy.test",
		});
		expect(result.BASE).toBe("https://my-proxy.test");
	});
});

describe("Codex wrapper router provider", () => {
	function codexArgs(env: Record<string, string>): string[] {
		const dir = mkdtempSync(join(tmpdir(), "superset-codex-"));
		const fake = join(dir, "codex");
		writeFileSync(fake, `#!/bin/bash\nprintf '%s\\n' "$@"\n`, { mode: 0o755 });
		const out = execFileSync(
			"bash",
			[
				"-c",
				`REAL_BIN=${fake}\n${buildCodexWrapperExecLine(join(dir, "missing-notify.sh"))}`,
			],
			{
				env: { PATH: process.env.PATH ?? "", ...env },
				encoding: "utf-8",
			},
		);
		return out.trim().split("\n");
	}

	function routerHome(url: string): string {
		const dir = mkdtempSync(join(tmpdir(), "superset-router-"));
		mkdirSync(join(dir, "state"));
		writeFileSync(join(dir, "state", "agent-router-codex"), url);
		return dir;
	}

	it("adds a router provider that fetches its token from superset", () => {
		const args = codexArgs({
			SUPERSET_HOME_DIR: routerHome("https://router.test"),
			SUPERSET_ORGANIZATION_ID: "org-1",
		});
		expect(args).toContain('model_provider="paradev-router"');
		const provider = args.find((arg) =>
			arg.startsWith("model_providers.paradev-router="),
		);
		expect(provider).toContain('base_url="https://router.test/codex"');
		expect(provider).toContain("supports_websockets=false");
		expect(provider).toContain(
			'http_headers={"x-superset-organization-id"="org-1"}',
		);
		expect(provider).toMatch(
			/auth=\{command="[^"]+\/superset",args=\["auth","token"\]/,
		);
	});

	it("uses the placeholder bearer in a box", () => {
		const provider = codexArgs({
			SUPERSET_HOME_DIR: routerHome("https://router.test"),
			IS_SANDBOX: "1",
		}).find((arg) => arg.startsWith("model_providers.paradev-router="));
		expect(provider).toContain(`experimental_bearer_token="${PLACEHOLDER}"`);
	});

	it("adds nothing without a router account", () => {
		expect(
			codexArgs({ SUPERSET_HOME_DIR: routerHome("") }).some((arg) =>
				arg.includes("paradev-router"),
			),
		).toBe(false);
	});
});
