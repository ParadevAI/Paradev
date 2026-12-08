import { describe, expect, it } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildCodexWrapperExecLine } from "./agent-wrappers-claude-codex-opencode";
import { buildClaudeRouterBlock } from "./agent-wrappers-common";

const BIN_DIR = join(mkdtempSync(join(tmpdir(), "superset-bin-")), "Para dev");
const BIN = join(BIN_DIR, "superset");
mkdirSync(BIN_DIR);
writeFileSync(BIN, "#!/bin/sh\n", { mode: 0o755 });
const PLACEHOLDER = "proxy-injected-see-network-routing";

function home(routerUrl: string): string {
	const dir = mkdtempSync(join(tmpdir(), "superset-router-"));
	mkdirSync(join(dir, "state"));
	writeFileSync(join(dir, "state", "agent-router-claude-org-1"), routerUrl);
	return dir;
}

function launch(
	env: Record<string, string>,
	args: string[] = [],
): Record<string, string> {
	const out = execFileSync(
		"bash",
		[
			"-c",
			`${buildClaudeRouterBlock(BIN, PLACEHOLDER)}printf '%s\\n' "BASE=\${ANTHROPIC_BASE_URL:-}" "AUTH=\${ANTHROPIC_AUTH_TOKEN:-}" "OAUTH=\${CLAUDE_CODE_OAUTH_TOKEN:-}" "HEADERS=\${ANTHROPIC_CUSTOM_HEADERS:-}" "ARGS=\${_superset_claude_args[*]}"`,
			"claude",
			...args,
		],
		{
			cwd: BIN_DIR,
			env: {
				PATH: process.env.PATH ?? "",
				HOME: BIN_DIR,
				SUPERSET_ORGANIZATION_ID: "org-1",
				...env,
			},
			encoding: "utf-8",
		},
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
			SUPERSET_SANDBOX_WORKSPACE_ID: "ws-1",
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

	it("leaves Claude alone when its settings bring their own gateway", () => {
		const configDir = mkdtempSync(join(tmpdir(), "claude-config-"));
		writeFileSync(
			join(configDir, "settings.json"),
			JSON.stringify({ env: { ANTHROPIC_BASE_URL: "https://company.test" } }),
		);
		const env = { SUPERSET_HOME_DIR: home("https://router.test") };
		const own = launch({ ...env, CLAUDE_CONFIG_DIR: configDir });
		expect(own.BASE).toBe("");
		expect(own.ARGS).toBe("");
		expect(launch(env, ["--settings", "{}"]).BASE).toBe("");
		expect(launch(env, ["--", "--settings"]).BASE).toBe(
			"https://router.test/claude",
		);
	});

	it("routes only the organization that has the account", () => {
		const result = launch({
			SUPERSET_HOME_DIR: home("https://router.test"),
			SUPERSET_ORGANIZATION_ID: "org-2",
		});
		expect(result.BASE).toBe("");
	});

	it("uses the local login when that is the default, also inside a routed agent", () => {
		const dir = home("https://router.test");
		writeFileSync(join(dir, "state", "agent-local-default-claude"), "");
		const result = launch({
			SUPERSET_HOME_DIR: dir,
			ANTHROPIC_BASE_URL: "https://router.test/claude",
			SUPERSET_ROUTED_ANTHROPIC_BASE_URL: "https://router.test/claude",
		});
		expect(result.BASE).toBe("");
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
				`REAL_BIN=${fake}\n${buildCodexWrapperExecLine(join(dir, "missing-notify.sh"), BIN)}`,
			],
			{
				env: {
					PATH: process.env.PATH ?? "",
					HOME: BIN_DIR,
					SUPERSET_ORGANIZATION_ID: "org-1",
					...env,
				},
				encoding: "utf-8",
			},
		);
		return out.trim().split("\n");
	}

	function routerHome(url: string): string {
		const dir = mkdtempSync(join(tmpdir(), "superset-router-"));
		mkdirSync(join(dir, "state"));
		writeFileSync(join(dir, "state", "agent-router-codex-org-1"), url);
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
			SUPERSET_SANDBOX_WORKSPACE_ID: "ws-1",
		}).find((arg) => arg.startsWith("model_providers.paradev-router="));
		expect(provider).toContain(`experimental_bearer_token="${PLACEHOLDER}"`);
	});

	it("keeps a provider the user set in config.toml", () => {
		const codexHome = mkdtempSync(join(tmpdir(), "codex-home-"));
		writeFileSync(
			join(codexHome, "config.toml"),
			'model_provider = "company"\n',
		);
		expect(
			codexArgs({
				SUPERSET_HOME_DIR: routerHome("https://router.test"),
				CODEX_HOME: codexHome,
			}).some((arg) => arg.includes("paradev-router")),
		).toBe(false);
	});

	it("adds nothing without a router account", () => {
		expect(
			codexArgs({ SUPERSET_HOME_DIR: routerHome("") }).some((arg) =>
				arg.includes("paradev-router"),
			),
		).toBe(false);
	});
});
