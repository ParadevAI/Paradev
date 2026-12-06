/**
 * Lets a real cloud workspace, created by this box's dev API, call that API
 * back: a box cannot reach another box's localhost. Starts the gate, puts a
 * tunnel in front of the API that admits only box traffic, and points
 * SANDBOX_API_URL at it. Ctrl-C closes the tunnel and takes it out of .env.
 *
 *   bun scripts/cloud-e2e-dev.ts        (skill: .agents/skills/cloud-e2e-dev)
 */
import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { SANDBOX_PORTS } from "../packages/shared/src/sandbox/contract";
import {
	SANDBOX_API_CREDENTIAL_HEADER,
	sandboxGateUrl,
	signSandboxGateTicket,
} from "../packages/shared/src/sandbox/gate";

const ROOT = join(import.meta.dir, "..");
const ENV_FILE = join(ROOT, ".env");
const PRODUCTION_GATE_ORIGIN = "https://*.sandbox.supersetusercontent.com";
const TUNNEL_URL = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/;
/** A quick tunnel answers about a minute after cloudflared prints it. */
const READY_DEADLINE_MS = 120_000;
const children: ChildProcess[] = [];

function fail(message: string): never {
	console.error(`cloud-e2e-dev: ${message}`);
	process.exit(1);
}

function step(message: string) {
	console.log(`cloud-e2e-dev: ${message}`);
}

/** As the stack reads .env: bash keeps a repeated key's last value, Bun's own loader its first. */
export function stackEnv(): Record<string, string> {
	const out = spawnSync(
		"bash",
		["-c", `set -a; . "$1"; set +a; env -0`, "_", ENV_FILE],
		{ encoding: "utf8" },
	);
	if (out.status !== 0) fail(`${ENV_FILE} did not source`);
	return Object.fromEntries(
		out.stdout
			.split("\0")
			.filter(Boolean)
			.map((entry) => {
				const at = entry.indexOf("=");
				return [entry.slice(0, at), entry.slice(at + 1)];
			}),
	);
}

async function until(what: string, check: () => Promise<boolean>) {
	const deadline = Date.now() + READY_DEADLINE_MS;
	while (!(await check().catch(() => false))) {
		if (Date.now() > deadline) fail(`${what} did not come up`);
		await Bun.sleep(1_000);
	}
}

/** Stops: the dev API writing to the production database. */
export async function refuseProductionDatabase(env: Record<string, string>) {
	const neon = async (path: string) => {
		const response = await fetch(
			`https://console.neon.tech/api/v2/projects/${env.NEON_PROJECT_ID}${path}`,
			{ headers: { authorization: `Bearer ${env.NEON_API_KEY}` } },
		);
		if (!response.ok) fail(`Neon answered ${response.status} for ${path}`);
		return response.json();
	};
	const host = new URL(env.DATABASE_URL ?? "").hostname.split(".")[0];
	const { endpoints } = await neon("/endpoints");
	const endpoint = endpoints.find(
		(entry: { host: string }) =>
			entry.host.split(".")[0] === host?.replace(/-pooler$/, ""),
	);
	if (!endpoint) {
		fail(
			"DATABASE_URL is not in NEON_PROJECT_ID; cannot prove it is not production",
		);
	}
	const { branch } = await neon(`/branches/${endpoint.branch_id}`);
	if (branch.default !== false) fail("DATABASE_URL is the production branch");
	step(`database is Neon branch ${branch.name}`);
}

/**
 * Stops: tickets and box credentials that production accepts, which a local
 * secret equal to production's would mint. The production gate must refuse one.
 */
export async function refuseProductionGateSecret(env: Record<string, string>) {
	const workspaceId = randomUUID();
	const port = SANDBOX_PORTS.hostService;
	const ticket = await signSandboxGateTicket(env.SANDBOX_GATE_SECRET ?? "", {
		workspaceId,
		userId: randomUUID(),
		port,
		exp: Math.floor(Date.now() / 1000) + 60,
	});
	const response = await fetch(
		sandboxGateUrl(PRODUCTION_GATE_ORIGIN, workspaceId, port),
		{ headers: { authorization: `Bearer ${ticket}` } },
	);
	if (response.status !== 401) {
		fail(
			`production gate answered ${response.status}, not 401, to a local ticket`,
		);
	}
	step("production gate refuses local tickets");
}

const PRODUCTION_SANDBOX_PROJECT_ID = "prj_mvHIiIZ1QUEpBK2cxmL1PCzOYPfb";

/** Stops: the dev API creating, stopping or deleting boxes in production's `sandboxes` project. */
export function refuseProductionSandboxProject(env: Record<string, string>) {
	if (env.VERCEL_SANDBOX_PROJECT_ID === PRODUCTION_SANDBOX_PROJECT_ID) {
		fail("VERCEL_SANDBOX_PROJECT_ID is production's sandboxes project");
	}
}

async function startGate(env: Record<string, string>) {
	const origin = env.SANDBOX_GATE_ORIGIN ?? "";
	const answers = async () =>
		(await fetch(origin, { method: "OPTIONS" })).status === 204;
	if (!(await answers().catch(() => false))) {
		children.push(
			spawn("bun", ["run", "dev"], {
				cwd: join(ROOT, "apps/gate"),
				stdio: "ignore",
			}),
		);
		await until(`gate at ${origin}`, answers);
	}
	step(`gate at ${origin}`);
}

/**
 * Stops: a public URL onto a dev API whose sign-in takes known credentials.
 * Only requests the box firewall stamped get through; the API checks the stamp.
 */
export function serveBoxOnlyProxy(apiOrigin: string) {
	return Bun.serve({
		hostname: "127.0.0.1",
		port: 0,
		fetch(request) {
			if (!request.headers.has(SANDBOX_API_CREDENTIAL_HEADER)) {
				return new Response(null, { status: 403 });
			}
			const url = new URL(request.url);
			return fetch(new URL(`${url.pathname}${url.search}`, apiOrigin), {
				method: request.method,
				headers: request.headers,
				body: request.body,
				redirect: "manual",
			});
		},
	});
}

export async function openTunnel(port: number): Promise<string> {
	const tunnel = spawn(
		"cloudflared",
		["tunnel", "--no-autoupdate", "--url", `http://127.0.0.1:${port}`],
		{ stdio: ["ignore", "ignore", "pipe"] },
	);
	tunnel.on("error", () =>
		fail("cloudflared is not on PATH; see .agents/skills/cloud-e2e-dev"),
	);
	children.push(tunnel);
	let lastLine = "";
	const url = await new Promise<string>((resolve) => {
		tunnel.stderr?.on("data", (chunk: Buffer) => {
			const text = chunk.toString();
			lastLine = text.trim().split("\n").at(-1) ?? lastLine;
			const found = text.match(TUNNEL_URL);
			if (found) resolve(found[0]);
		});
		tunnel.on("exit", () =>
			fail(`cloudflared exited, boxes cannot reach the API: ${lastLine}`),
		);
	});
	await until(`tunnel ${url}`, async () => {
		const [stranger, box] = await Promise.all([
			fetch(`${url}/api/health`),
			fetch(`${url}/api/health`, {
				headers: { [SANDBOX_API_CREDENTIAL_HEADER]: "probe" },
			}),
		]);
		return stranger.status === 403 && box.ok;
	});
	return url;
}

const MARKER = "# cloud-e2e-dev: removed when the script exits";

/** Appended last, so it wins for the stack's bash and for next.config's dotenv. */
function setSandboxApiUrl(url: string | null) {
	const kept = readFileSync(ENV_FILE, "utf8")
		.trimEnd()
		.split("\n")
		.filter((line) => line !== MARKER && !line.startsWith("SANDBOX_API_URL="));
	if (url) kept.push(MARKER, `SANDBOX_API_URL=${url}`);
	writeFileSync(ENV_FILE, `${kept.join("\n")}\n`);
}

const respawnStack = () =>
	spawnSync("tmux", ["respawn-window", "-k", "-t", "paradev:stack"]).status ===
	0;
let apiHasTunnel = false;

/** next.config reads the root .env once, at start. */
async function restartApi(env: Record<string, string>) {
	if (!respawnStack()) {
		fail("no tmux window paradev:stack to restart; restart the API yourself");
	}
	apiHasTunnel = true;
	await until(
		"API",
		async () => (await fetch(`${env.NEXT_PUBLIC_API_URL}/api/health`)).ok,
	);
}

/** The restart stops: boxes created after the session being handed a dead URL. */
function closeEverything() {
	setSandboxApiUrl(null);
	for (const child of children) child.kill();
	if (apiHasTunnel) respawnStack();
}

export async function bringUp(env: Record<string, string>): Promise<string> {
	process.on("exit", closeEverything);
	process.on("SIGINT", () => process.exit(130));
	process.on("SIGTERM", () => process.exit(143));
	await startGate(env);
	const proxy = serveBoxOnlyProxy(env.NEXT_PUBLIC_API_URL ?? "");
	const url = await openTunnel(proxy.port ?? fail("the proxy has no port"));
	setSandboxApiUrl(url);
	await restartApi(env);
	step(`boxes call the API at ${url}; Ctrl-C closes it`);
	return url;
}

if (import.meta.main) {
	const env = stackEnv();
	await refuseProductionDatabase(env);
	await refuseProductionGateSecret(env);
	refuseProductionSandboxProject(env);
	await bringUp(env);
	await new Promise(() => {});
}
