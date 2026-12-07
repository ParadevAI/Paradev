import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * Checks the agent router the way the apps use it, as the signed-in person:
 * lists their accounts, then sends one short prompt through the real `claude`,
 * `codex` and `pdev`. An agent with no router account is skipped.
 *
 * Usage: bun run packages/trpc/scripts/check-agent-router.ts
 */

const ROUTER = (
	process.env.SUPERSET_ROUTER_URL ?? "https://router.superset.sh"
).replace(/\/+$/, "");
const PROMPT = "Reply with the single word READY.";
const AGENT_TIMEOUT_MS = 120_000;
const TOKEN_COMMAND = `superset auth mcp-headers | sed -n 's/.*Bearer \\([^"]*\\)".*/\\1/p'`;

interface Account {
	id: string;
	agent: string;
	kind: string;
	status: string;
	isDefault: boolean;
	lastUsedAt: string | null;
}

let failed = false;
function report(
	result: "PASS" | "FAIL" | "SKIP",
	name: string,
	detail: string,
) {
	if (result === "FAIL") failed = true;
	console.log(`${result}  ${name}: ${detail}`);
}

async function run(
	command: string[],
	env: Record<string, string | undefined>,
	cwd: string,
) {
	const child = Bun.spawn(command, {
		cwd,
		env,
		stdin: "ignore",
		stdout: "pipe",
		stderr: "pipe",
		timeout: AGENT_TIMEOUT_MS,
	});
	const [stdout, stderr, code] = await Promise.all([
		new Response(child.stdout).text(),
		new Response(child.stderr).text(),
		child.exited,
	]);
	return { stdout, stderr, code };
}

const signIn = await run(
	["superset", "auth", "mcp-headers"],
	process.env,
	tmpdir(),
);
if (signIn.code !== 0)
	throw new Error("Not signed in. Run `superset auth login`.");
const headers = JSON.parse(signIn.stdout) as Record<string, string>;
const organizationId = headers["x-superset-organization-id"] ?? "";
const token = (headers.Authorization ?? "").replace(/^Bearer /, "");

async function listAccounts(): Promise<Account[]> {
	const response = await fetch(`${ROUTER}/v1/accounts`, { headers });
	if (!response.ok)
		throw new Error(`/v1/accounts answered ${response.status}.`);
	return ((await response.json()) as { accounts: Account[] }).accounts;
}

const hello = await fetch(`${ROUTER}/claude/api/hello`);
report(hello.ok ? "PASS" : "FAIL", "router", `answered ${hello.status}`);

const before = await listAccounts();
report(
	"PASS",
	"accounts",
	before
		.map(
			(account) =>
				`${account.agent} ${account.kind} ${account.status}${account.isDefault ? " (default)" : ""}`,
		)
		.join(", ") || "none",
);

const cleanEnv: Record<string, string | undefined> = Object.fromEntries(
	Object.entries(process.env).filter(
		([name]) => !/^(ANTHROPIC|CLAUDE|OPENAI|CODEX|PDEV)/.test(name),
	),
);
cleanEnv.SUPERSET_AGENT_ROUTER_OFF = "1";
const home = await mkdtemp(join(tmpdir(), "check-agent-router-"));

const agents = {
	claude: {
		command: [
			"claude",
			"-p",
			PROMPT,
			"--settings",
			JSON.stringify({ apiKeyHelper: TOKEN_COMMAND }),
		],
		env: {
			CLAUDE_CONFIG_DIR: home,
			ANTHROPIC_BASE_URL: `${ROUTER}/claude`,
			ANTHROPIC_CUSTOM_HEADERS: `x-superset-organization-id: ${organizationId}`,
		},
	},
	codex: {
		command: [
			"codex",
			"exec",
			"--skip-git-repo-check",
			"--sandbox",
			"read-only",
			"-c",
			'model_provider="router-check"',
			"-c",
			`model_providers.router-check={name="Paradev",base_url="${ROUTER}/codex",wire_api="responses",env_key="ROUTER_CHECK_TOKEN",http_headers={"x-superset-organization-id"="${organizationId}"},supports_websockets=false}`,
			PROMPT,
		],
		env: { CODEX_HOME: home, ROUTER_CHECK_TOKEN: token },
	},
	pdev: { command: ["pdev", "-p", PROMPT], env: { PDEV_GATEWAY_URL: ROUTER } },
};

try {
	for (const [agent, { command, env }] of Object.entries(agents)) {
		if (
			agent !== "pdev" &&
			!before.some((account) => account.agent === agent)
		) {
			report("SKIP", agent, "no router account");
			continue;
		}
		const started = new Date().toISOString();
		const result = await run(command, { ...cleanEnv, ...env }, home);
		const answered = result.code === 0 && /READY/.test(result.stdout);
		if (!answered) {
			const output = `${result.stderr}\n${result.stdout}`.replaceAll(
				token,
				"<token>",
			);
			report(
				"FAIL",
				agent,
				`exit ${result.code}: ${output.trim().slice(-400)}`,
			);
			continue;
		}
		if (agent === "pdev") {
			report("PASS", agent, "answered");
			continue;
		}
		const used = (await listAccounts()).find(
			(account) =>
				account.agent === agent && (account.lastUsedAt ?? "") >= started,
		);
		report(
			used ? "PASS" : "FAIL",
			agent,
			used
				? `answered on a router ${used.kind} account`
				: "answered, but the router did not record the call",
		);
	}
} finally {
	await rm(home, { recursive: true, force: true });
}
process.exit(failed ? 1 : 0);
