/**
 * Lets a real cloud workspace, created by this box's dev API, call that API
 * back: a box cannot reach another box's localhost. Starts the gate, puts a
 * tunnel in front of the API that admits only a valid box credential, and
 * points SANDBOX_API_URL at it. Ctrl-C, SIGTERM or closing the terminal closes
 * the tunnel and takes SANDBOX_API_URL out of .env.
 *
 *   bun scripts/cloud-e2e-dev.ts        (skill: .agents/skills/cloud-e2e-dev)
 */
import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { randomUUID, timingSafeEqual } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SANDBOX_PORTS } from "../packages/shared/src/sandbox/contract";
import {
	SANDBOX_API_CREDENTIAL_HEADER,
	sandboxApiCredential,
	sandboxGateUrl,
	signSandboxGateTicket,
} from "../packages/shared/src/sandbox/gate";

const ROOT = join(import.meta.dir, "..");
const ENV_FILE = join(ROOT, ".env");
const PRODUCTION_GATE_ORIGIN = "https://*.sandbox.supersetusercontent.com";
const PRODUCTION_SANDBOX_PROJECT_ID = "prj_mvHIiIZ1QUEpBK2cxmL1PCzOYPfb";
const TUNNEL_URL = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/;
/** A quick tunnel answers about a minute after cloudflared prints it. */
const READY_DEADLINE_MS = 120_000;
const children: ChildProcess[] = [];
let apiHasTunnel = false;

function fail(message: string): never {
	console.error(`cloud-e2e-dev: ${message}`);
	process.exit(1);
}

function step(message: string) {
	console.log(`cloud-e2e-dev: ${message}`);
}

const sourced = spawnSync(
	"bash",
	["-c", `set -a; . "$1"; set +a; env -0`, "_", ENV_FILE],
	{ encoding: "utf8" },
);
if (sourced.status !== 0) fail(`${ENV_FILE} did not source`);
const env: Record<string, string> = Object.fromEntries(
	sourced.stdout.split("\0").map((entry) => entry.split(/=(.*)/s, 2)),
);
const SECRET = env.SANDBOX_GATE_SECRET ?? "";

/** `check` answers null when ready, else what it saw. */
async function until(what: string, check: () => Promise<string | null>) {
	const deadline = Date.now() + READY_DEADLINE_MS;
	for (;;) {
		const seen = await check().catch(String);
		if (seen === null) return;
		if (Date.now() > deadline) fail(`${what} did not come up: ${seen}`);
		await Bun.sleep(1_000);
	}
}

function statusIs(want: number, url: string, init?: RequestInit) {
	return async () => {
		const { status } = await fetch(url, init);
		return status === want ? null : `status ${status}`;
	};
}

const credentialFor = async (workspaceId: string) =>
	`${workspaceId}.${await sandboxApiCredential(SECRET, workspaceId)}`;

/** Stops: the dev API writing to the production database. */
async function refuseProductionDatabase() {
	const neon = async (path: string) => {
		const response = await fetch(
			`https://console.neon.tech/api/v2/projects/${env.NEON_PROJECT_ID}${path}`,
			{ headers: { authorization: `Bearer ${env.NEON_API_KEY}` } },
		);
		if (!response.ok) fail(`Neon answered ${response.status} for ${path}`);
		return response.json();
	};
	const { endpoints } = await neon("/endpoints");
	for (const key of ["DATABASE_URL", "DATABASE_URL_UNPOOLED"]) {
		const host = new URL(env[key] ?? "").hostname.split(".")[0];
		const endpoint = endpoints.find(
			(entry: { host: string }) =>
				entry.host.split(".")[0] === host?.replace(/-pooler$/, ""),
		);
		if (!endpoint)
			fail(`${key} is not in NEON_PROJECT_ID, so not provably dev`);
		const { branch } = await neon(`/branches/${endpoint.branch_id}`);
		if (branch.default !== false) fail(`${key} is the production branch`);
		step(`${key} is Neon branch ${branch.name}`);
	}
}

/**
 * Stops: tickets and box credentials that production accepts, which a local
 * secret equal to production's would mint. The production gate must refuse one.
 */
async function refuseProductionGateSecret() {
	const workspaceId = randomUUID();
	const port = SANDBOX_PORTS.hostService;
	const ticket = await signSandboxGateTicket(SECRET, {
		workspaceId,
		userId: randomUUID(),
		port,
		exp: Math.floor(Date.now() / 1000) + 60,
	});
	const refused = await statusIs(
		401,
		sandboxGateUrl(PRODUCTION_GATE_ORIGIN, workspaceId, port),
		{ headers: { authorization: `Bearer ${ticket}` } },
	)();
	if (refused)
		fail(`production gate gave ${refused} to a local ticket, not 401`);
	step("production gate refuses local tickets");
}

/** Stops: a whole session of setup before the first create fails on Vercel auth. */
async function refuseUnusableSandboxToken() {
	const project = env.VERCEL_SANDBOX_PROJECT_ID ?? "";
	const status = await fetch(
		`https://api.vercel.com/v9/projects/${project}?teamId=${env.VERCEL_SANDBOX_TEAM_ID}`,
		{ headers: { authorization: `Bearer ${env.VERCEL_SANDBOX_TOKEN}` } },
	).then(
		(response) => response.status,
		() => "no answer",
	);
	if (status !== 200)
		fail(`Vercel gave ${status} for ${project} with VERCEL_SANDBOX_TOKEN`);
	step(`VERCEL_SANDBOX_TOKEN reads ${project}`);
}

/** Its own process group, so closing kills it and everything it started. */
function spawnGroup(command: string, args: string[], cwd: string) {
	const stderr = command === "cloudflared" ? "pipe" : "ignore";
	const child = spawn(command, args, {
		cwd,
		detached: true,
		stdio: ["ignore", "ignore", stderr],
	});
	children.push(child);
	return child;
}

/**
 * Stops: a public URL onto a dev API whose sign-in takes known credentials.
 * Only a valid box credential gets through, without cookie or authorization,
 * so the API can see a request only as that box.
 */
function serveBoxOnlyProxy() {
	return Bun.serve({
		hostname: "127.0.0.1",
		port: 0,
		async fetch(request) {
			const header = request.headers.get(SANDBOX_API_CREDENTIAL_HEADER) ?? "";
			const given = Buffer.from(header);
			const expected = Buffer.from(
				await credentialFor(header.split(".")[0] ?? ""),
			);
			if (
				given.length !== expected.length ||
				!timingSafeEqual(given, expected)
			) {
				return new Response(null, { status: 403 });
			}
			const headers = new Headers(request.headers);
			headers.delete("cookie");
			headers.delete("authorization");
			const { pathname, search } = new URL(request.url);
			const target = new URL(`${pathname}${search}`, env.NEXT_PUBLIC_API_URL);
			const { method, body } = request;
			return fetch(target, { method, headers, body, redirect: "manual" });
		},
	});
}

async function openTunnel(origin: string): Promise<string> {
	const tunnel = spawnGroup(
		"cloudflared",
		["tunnel", "--no-autoupdate", "--url", origin],
		ROOT,
	);
	tunnel.on("error", () => fail("cloudflared is not on PATH; see the skill"));
	let lastLine = "";
	tunnel.on("exit", () => fail(`cloudflared exited: ${lastLine}`));
	const url = await new Promise<string>((resolve) => {
		tunnel.stderr?.on("data", (chunk: Buffer) => {
			const text = chunk.toString();
			lastLine = text.trim().split("\n").at(-1) ?? lastLine;
			const found = text.match(TUNNEL_URL);
			if (found) resolve(found[0]);
		});
	});
	const probe = await credentialFor(randomUUID());
	await until(`tunnel ${url}`, async () => {
		const [junk, box] = await Promise.all(
			["junk.junk", probe].map(async (value) => {
				const headers = { [SANDBOX_API_CREDENTIAL_HEADER]: value };
				return (await fetch(`${url}/api/health`, { headers })).status;
			}),
		);
		return junk === 403 && box === 200
			? null
			: `junk credential ${junk}, box credential ${box}`;
	});
	return url;
}

/** Appended last, so it wins for the stack's bash and for next.config's dotenv. */
function setSandboxApiUrl(url: string | null) {
	const kept = readFileSync(ENV_FILE, "utf8")
		.trimEnd()
		.split("\n")
		.filter((line) => !line.startsWith("SANDBOX_API_URL="));
	if (url) kept.push(`SANDBOX_API_URL=${url}`);
	writeFileSync(ENV_FILE, `${kept.join("\n")}\n`);
}

/** next.config reads the root .env once, at start. */
function restartApi(): boolean {
	const tmux = ["respawn-window", "-k", "-t", "paradev:stack"];
	return spawnSync("tmux", tmux).status === 0;
}

/** The restart stops: boxes created after the session being handed a dead URL. */
function closeEverything() {
	setSandboxApiUrl(null);
	for (const child of children) {
		if (child.pid && child.exitCode === null) process.kill(-child.pid);
	}
	if (apiHasTunnel) restartApi();
}

await refuseProductionDatabase();
await refuseProductionGateSecret();
// Stops: the dev API creating, stopping or deleting boxes in production's project.
if (env.VERCEL_SANDBOX_PROJECT_ID === PRODUCTION_SANDBOX_PROJECT_ID) {
	fail("VERCEL_SANDBOX_PROJECT_ID is production's sandboxes project");
}
await refuseUnusableSandboxToken();
process.on("exit", closeEverything);
for (const signal of ["SIGINT", "SIGTERM", "SIGHUP"] as const) {
	process.on(signal, () => process.exit(1));
}

const gate = env.SANDBOX_GATE_ORIGIN ?? "";
const gateAnswers = statusIs(204, gate, { method: "OPTIONS" });
if ((await gateAnswers().catch(String)) !== null) {
	spawnGroup("bun", ["run", "dev"], join(ROOT, "apps/gate"));
	await until(`gate at ${gate}`, gateAnswers);
}
step(`gate at ${gate}`);

const url = await openTunnel(serveBoxOnlyProxy().url.href);
setSandboxApiUrl(url);
if (!restartApi())
	fail("no tmux window paradev:stack; restart the API yourself");
apiHasTunnel = true;
await until("API", statusIs(200, `${env.NEXT_PUBLIC_API_URL}/api/health`));
step(`boxes call the API at ${url}; Ctrl-C closes it`);
