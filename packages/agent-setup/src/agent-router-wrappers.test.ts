import { describe, expect, it } from "bun:test";
import { execFileSync } from "node:child_process";
import {
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	symlinkSync,
	writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildAgyRouterBlock } from "./agent-wrappers-agy";
import { buildCodexWrapperExecLine } from "./agent-wrappers-claude-codex-opencode";
import { buildClaudeRouterBlock } from "./agent-wrappers-common";

import { hasProviderOverride } from "./provider-overrides";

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
	it("only loads the selected host token for a direct local launch", () => {
		const dir = mkdtempSync(join(BIN_DIR, ".claude-paradev-"));
		writeFileSync(join(dir, ".paradev-setup-token"), "sk-ant-oat01-test");
		const env = { CLAUDE_CONFIG_DIR: dir };
		expect(launch(env).OAUTH).toBe("sk-ant-oat01-test");
		expect(
			launch({ ...env, SUPERSET_HOME_DIR: home("https://router.test") }).OAUTH,
		).toBe("");
		expect(launch({ ...env, SUPERSET_SANDBOX_WORKSPACE_ID: "box" }).OAUTH).toBe(
			"",
		);
		expect(
			launch({ ...env, ANTHROPIC_BASE_URL: "https://other.test" }).OAUTH,
		).toBe("");
	});

	it("drops an inherited host token when a nested launch selects another profile", () => {
		const inherited = {
			CLAUDE_CODE_OAUTH_TOKEN: "sk-ant-oat01-parent",
			SUPERSET_LOCAL_CLAUDE_TOKEN_SET: "1",
			CLAUDE_CONFIG_DIR: join(BIN_DIR, ".claude-2"),
		};
		expect(launch(inherited).OAUTH).toBe("");
		expect(launch({ CLAUDE_CODE_OAUTH_TOKEN: "sk-ant-oat01-own" }).OAUTH).toBe(
			"sk-ant-oat01-own",
		);
	});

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

	it("sends the confirmed Claude account even after the local default changes", () => {
		const root = home("https://router.test");
		writeFileSync(join(root, "state", "agent-local-default-claude"), "");
		const env = {
			SUPERSET_HOME_DIR: root,
			SUPERSET_CHAT_ACCOUNT: "router:team",
		};
		expect(launch(env).HEADERS).toContain("x-pdev-account: team");
		expect(launch({ ...env, SUPERSET_CHAT_ACCOUNT: "local" }).BASE).toBe("");
	});
	it("keeps a base URL the user exported", () => {
		const result = launch({
			SUPERSET_HOME_DIR: home("https://router.test"),
			ANTHROPIC_BASE_URL: "https://my-proxy.test",
		});
		expect(result.BASE).toBe("https://my-proxy.test");
	});

	it("leaves Claude alone when its settings bring their own gateway", async () => {
		const configDir = mkdtempSync(join(tmpdir(), "claude-config-"));
		writeFileSync(
			join(configDir, "settings.json"),
			JSON.stringify({ env: { ANTHROPIC_BASE_URL: "https://company.test" } }),
		);
		const env = { SUPERSET_HOME_DIR: home("https://router.test") };
		const own = launch({ ...env, CLAUDE_CONFIG_DIR: configDir });
		expect(own.BASE).toBe("");
		expect(
			await hasProviderOverride(
				"claude",
				{ CLAUDE_CONFIG_DIR: configDir },
				BIN_DIR,
			),
		).toBe(true);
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
	function codexArgs(
		env: Record<string, string>,
		args: string[] = [],
	): string[] {
		const dir = mkdtempSync(join(tmpdir(), "superset-codex-"));
		const fake = join(dir, "codex");
		writeFileSync(fake, `#!/bin/bash\nprintf '%s\\n' "$@"\n`, { mode: 0o755 });
		const out = execFileSync(
			"bash",
			[
				"-c",
				`REAL_BIN=${fake}\n${buildCodexWrapperExecLine(join(dir, "missing-notify.sh"), BIN)}`,
				"codex",
				...args,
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

	async function routedWith(config: string) {
		const codexHome = mkdtempSync(join(tmpdir(), "codex-home-"));
		writeFileSync(join(codexHome, "config.toml"), config);
		const routed = codexArgs({
			SUPERSET_HOME_DIR: routerHome("https://router.test"),
			CODEX_HOME: codexHome,
		}).includes('model_provider="paradev-router"');
		expect(
			await hasProviderOverride("codex", { CODEX_HOME: codexHome }, BIN_DIR),
		).toBe(!routed);
		return routed;
	}

	it.each([
		'model_provider = "company"\n',
		'model_provider = "openai-compat"\n',
		'model_provider = "azure" # was = "openai"\n',
		'model_provider = "openai"\n[profiles.w]\nmodel_provider = "azure"\n',
	])("keeps a provider the user set in config.toml: %j", async (config) => {
		expect(await routedWith(config)).toBe(false);
	});

	it.each([
		'model_provider = "openai"\nmodel = "gpt-5"\n',
		"\tmodel_provider='openai' # default\n",
	])("routes when config.toml names only Codex's default openai provider: %j", async (config) => {
		expect(await routedWith(config)).toBe(true);
	});

	it("carries the confirmed Codex preference across a concurrent change of default", () => {
		const root = routerHome("https://router.test");
		writeFileSync(join(root, "state", "agent-local-default-codex"), "");
		const env = {
			SUPERSET_HOME_DIR: root,
			SUPERSET_CHAT_ACCOUNT: "router:team",
		};
		expect(codexArgs(env).join(" ")).toContain('"x-pdev-account"="team"');
		expect(() =>
			codexArgs({ ...env, OPENAI_BASE_URL: "https://custom.test" }),
		).toThrow();
		expect(
			codexArgs({
				SUPERSET_HOME_DIR: routerHome("https://router.test"),
				SUPERSET_CHAT_ACCOUNT: "local",
			}),
		).not.toContain('model_provider="paradev-router"');
	});

	const SESSION = "019b6f0a-1c2d-7e3f-8a4b-5c6d7e8f9a0b";

	function codexHomeWith(provider: string): string {
		const codexHome = mkdtempSync(join(tmpdir(), "codex-home-"));
		const shared = mkdtempSync(join(tmpdir(), "codex-sessions-"));
		symlinkSync(shared, join(codexHome, "sessions"));
		const day = join(shared, "2026", "12", "29");
		mkdirSync(day, { recursive: true });
		writeFileSync(
			join(day, `rollout-2026-12-29T10-00-00-${SESSION}.jsonl`),
			`${JSON.stringify({ type: "session_meta", payload: { id: SESSION, model_provider: provider } })}\n`,
		);
		return codexHome;
	}

	function relaunch(provider: string, routed: boolean, args: string[]) {
		return codexArgs(
			{
				SUPERSET_HOME_DIR: routerHome(routed ? "https://router.test" : ""),
				CODEX_HOME: codexHomeWith(provider),
			},
			args,
		).slice(-args.length);
	}

	it.each([
		["chatgpt", true],
		["openai", true],
		["paradev-router", false],
	])("forks a %s session when the launch is on the other side of the router (routed: %p)", (provider, routed) => {
		expect(
			relaunch(provider, routed, ["-m", "gpt-5", "resume", SESSION, "go on"]),
		).toEqual(["-m", "gpt-5", "fork", SESSION, "go on"]);
	});

	it.each([
		["paradev-router", true, ["resume", SESSION]],
		["chatgpt", false, ["resume", SESSION]],
		["chatgpt", true, ["resume", "--last"]],
		["chatgpt", true, ["exec", "resume", SESSION]],
		["chatgpt", true, ["--", "resume", SESSION]],
		["chatgpt", true, ["resume", "019b6f0a-0000-7000-8000-000000000000"]],
	])("keeps the arguments of a %s launch (routed: %p): %j", (provider, routed, args) => {
		expect(relaunch(provider, routed, args)).toEqual(args);
	});

	it("adds nothing without a router account", () => {
		expect(
			codexArgs({ SUPERSET_HOME_DIR: routerHome("") }).some((arg) =>
				arg.includes("paradev-router"),
			),
		).toBe(false);
	});
});

describe("buildAgyRouterBlock", () => {
	function launchAgy(
		env: Record<string, string>,
		args: string[] = [],
	): { lines: string[]; userHome: string } {
		const userHome = mkdtempSync(join(tmpdir(), "superset-agy-home-"));
		const supersetHome = mkdtempSync(join(tmpdir(), "superset-router-"));
		mkdirSync(join(supersetHome, "state"));
		writeFileSync(
			join(supersetHome, "state", "agent-router-agy-org-1"),
			"https://router.test",
		);
		const out = execFileSync(
			"bash",
			[
				"-c",
				`${buildAgyRouterBlock(PLACEHOLDER)}printf '%s\\n' "BASE=\${GOOGLE_GEMINI_BASE_URL:-}" "KEY=\${GEMINI_API_KEY:-}" "$@"`,
				"agy",
				...args,
			],
			{
				env: {
					PATH: process.env.PATH ?? "",
					HOME: userHome,
					SUPERSET_HOME_DIR: supersetHome,
					SUPERSET_ORGANIZATION_ID: "org-1",
					...env,
				},
				encoding: "utf-8",
			},
		);
		return { lines: out.trim().split("\n"), userHome };
	}
	const authState = (userHome: string) =>
		join(userHome, ".gemini/antigravity-cli/cache/acp-auth-state.json");

	it("sends agy in a box through the router with the stored key selected", () => {
		const { lines, userHome } = launchAgy(
			{ SUPERSET_SANDBOX_WORKSPACE_ID: "ws-1" },
			["acp"],
		);
		expect(lines).toEqual([
			"BASE=https://router.test/agy",
			`KEY=${PLACEHOLDER}`,
			"--settings",
			'{"modelProvider":"gemini"}',
			"acp",
		]);
		expect(readFileSync(authState(userHome), "utf8")).toBe(
			'{"methodId":"gemini-api-key"}',
		);
	});

	it("keeps a key the person exported in the box", () => {
		const { lines, userHome } = launchAgy(
			{ SUPERSET_SANDBOX_WORKSPACE_ID: "ws-1", GEMINI_API_KEY: "their-key" },
			["-p", "hi"],
		);
		expect(lines).toEqual(["BASE=", "KEY=their-key", "-p", "hi"]);
		expect(existsSync(authState(userHome))).toBe(false);
	});

	it("leaves agy on a person's machine on its Google sign-in", () => {
		const { lines } = launchAgy({}, ["-p", "hi"]);
		expect(lines).toEqual(["BASE=", "KEY=", "-p", "hi"]);
	});
});
