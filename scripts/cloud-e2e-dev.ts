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
import { basename, join } from "node:path";
import { APIError, Drive } from "@vercel/sandbox";
import { SQL } from "bun";
import {
	DEV_EMAIL,
	DEV_PASSWORD,
} from "../packages/shared/src/dev-credentials";
import {
	PRODUCTION_SANDBOX_PROJECT_ID,
	SANDBOX_PORTS,
	sandboxAgentToolsDrive,
} from "../packages/shared/src/sandbox/contract";
import {
	SANDBOX_API_CREDENTIAL_HEADER,
	sandboxApiCredential,
	sandboxGateUrl,
	signSandboxGateTicket,
} from "../packages/shared/src/sandbox/gate";
import {
	canRepairLogin,
	checkDevAccess,
	checkSandboxEntitlement,
	devApiOrigin,
	existingLoginNotice,
	isWorkspaceBranch,
	workspaceBranchName,
} from "./cloud-e2e-dev/access";
import { findDevEnvironment } from "./cloud-e2e-dev/environment";

const ROOT = join(import.meta.dir, "..");
const ENV_FILE = join(ROOT, ".env");
const PRODUCTION_GATE_ORIGIN = "https://*.sandbox.supersetusercontent.com";
/** Public, so a box clones it without a GitHub App installation. */
const E2E_REPOSITORY = {
	repoId: "1296269",
	owner: "octocat",
	name: "Hello-World",
	defaultBranch: "master",
};
const E2E_INSTALLATION_ID = "e2e-dev-installation";
const E2E_ENVIRONMENT_NAME = "e2e-dev-env";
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
	let branchId: string | undefined;
	for (const key of ["DATABASE_URL", "DATABASE_URL_UNPOOLED"]) {
		const host = new URL(env[key] ?? "").hostname.replace(/-pooler\./, ".");
		const endpoint = endpoints.find(
			(entry: { host: string }) => entry.host === host,
		);
		if (!endpoint)
			fail(`${key} is not in NEON_PROJECT_ID, so not provably dev`);
		if (branchId && branchId !== endpoint.branch_id)
			fail(
				"DATABASE_URL and DATABASE_URL_UNPOOLED point at different branches",
			);
		branchId = endpoint.branch_id;
		const { branch } = await neon(`/branches/${endpoint.branch_id}`);
		const workspaceName = workspaceBranchName(env, basename(ROOT));
		if (!isWorkspaceBranch(branch, env.NEON_BRANCH_ID, workspaceName))
			fail(
				`${key} must point at this worktree's unprotected, non-default Neon branch (${workspaceName})`,
			);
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

/**
 * Stops: the dev API creating, stopping or deleting boxes in production's
 * project, which Vercel also finds by name; and setup that ends in a create
 * failing on Vercel auth.
 */
async function refuseUnusableSandboxProject() {
	const project = env.VERCEL_SANDBOX_PROJECT_ID ?? "";
	const response = await fetch(
		`https://api.vercel.com/v9/projects/${encodeURIComponent(project)}?teamId=${env.VERCEL_SANDBOX_TEAM_ID}`,
		{ headers: { authorization: `Bearer ${env.VERCEL_SANDBOX_TOKEN}` } },
	);
	if (response.status !== 200)
		fail(
			`Vercel gave ${response.status} for ${project} with VERCEL_SANDBOX_TOKEN`,
		);
	const { id } = await response.json();
	if (!id || id === PRODUCTION_SANDBOX_PROJECT_ID)
		fail("VERCEL_SANDBOX_PROJECT_ID is production's sandboxes project");
	step(`VERCEL_SANDBOX_TOKEN reads ${project} (${id})`);
}

async function ownsSession(id: string, userId: string, organizationId: string) {
	const sql = new SQL(env.DATABASE_URL_UNPOOLED ?? "");
	try {
		const [row] =
			await sql`select 1 from auth.sessions s join auth.users u on u.id=s.user_id
			where s.id=${id} and s.user_id=${userId} and s.active_organization_id=${organizationId}
			and u.email=${DEV_EMAIL} and s.expires_at > now()`;
		return !!row;
	} finally {
		await sql.close();
	}
}

class LoginRepairError extends Error {}

async function repairDevLogin() {
	if (process.env.NODE_ENV !== "development")
		fail("--repair-dev-login requires NODE_ENV=development");
	if (!canRepairLogin(env, workspaceBranchName(env, basename(ROOT))))
		fail(
			"Login repair requires a dedicated Neon branch named cloud-<sandbox workspace UUID> or dev-<local workspace UUID>. A display name can select a shared branch.",
		);
	const sql = new SQL(env.DATABASE_URL_UNPOOLED ?? "");
	try {
		const notice = await sql.begin(async (tx) => {
			const [user] = await tx`
				select id from auth.users where email = ${DEV_EMAIL}
				and deleted_at is null and deletion_requested_at is null for update`;
			if (!user)
				throw new LoginRepairError(
					"Local Admin is missing or inactive. Check db:seed-dev on this branch.",
				);
			const existing = existingLoginNotice(
				await tx`
				select provider_id, password is not null as has_password
				from auth.accounts where user_id=${user.id}`,
			);
			if (existing) return existing;

			const { auth } = await import("../packages/auth/src/server").catch(() => {
				throw new LoginRepairError(
					"Could not load the development auth server. Check dependencies and auth configuration.",
				);
			});
			const password = await (await auth.$context).password.hash(DEV_PASSWORD);
			await tx`insert into auth.accounts (user_id, provider_id, account_id, password, updated_at)
				values (${user.id}, 'credential', ${user.id}, ${password}, now())`;
			return "Restored the Local Admin login. Run --check-access.";
		});
		step(notice);
	} finally {
		await sql.close();
	}
}

/**
 * Gives the dev account's active organization an environment on
 * E2E_REPOSITORY. Runs again without change; the rows are named e2e-dev-*.
 */
async function seedDevEnvironment({
	api,
	organizationId,
	userId,
	headers,
}: Awaited<ReturnType<typeof checkDevAccess>>) {
	const sql = new SQL(env.DATABASE_URL_UNPOOLED ?? "");
	const [installation] = await sql`
		insert into github_installations (organization_id, connected_by_user_id, installation_id, account_login, account_type)
		values (${organizationId}, ${userId}, ${E2E_INSTALLATION_ID}, 'e2e-dev-octocat', 'User')
		on conflict (installation_id) do update set organization_id = excluded.organization_id
		returning id`;
	const { repoId, owner, name, defaultBranch } = E2E_REPOSITORY;
	const [repository] = await sql`
		insert into github_repositories (installation_id, organization_id, repo_id, owner, name, full_name, default_branch, is_private)
		values (${installation.id}, ${organizationId}, ${repoId}, ${owner}, ${name}, ${`${owner}/${name}`}, ${defaultBranch}, false)
		on conflict (repo_id) do update set organization_id = excluded.organization_id
		where github_repositories.installation_id = excluded.installation_id
		returning id`;
	if (!repository) fail(`${owner}/${name} is already another installation's`);

	const findEnvironment = () =>
		findDevEnvironment(sql, organizationId, E2E_ENVIRONMENT_NAME);
	let environment = await findEnvironment();
	if (!environment) {
		const json = {
			organizationId,
			name: E2E_ENVIRONMENT_NAME,
			repositoryIds: [repository.id],
			primaryRepositoryId: repository.id,
		};
		const response = await fetch(`${api}/api/trpc/environment.create?batch=1`, {
			method: "POST",
			redirect: "manual",
			headers,
			body: JSON.stringify({ 0: { json } }),
		});
		const [answer] = await response.json();
		if (!answer?.result) fail(`environment.create answered ${response.status}`);
		environment = await findEnvironment();
	}
	await sql.close();
	step(
		`${E2E_ENVIRONMENT_NAME} on ${owner}/${name} in organization ${organizationId}`,
	);
	if (!environment?.bundle_sha)
		fail("No released sandbox bundle found. See the cloud-e2e-dev skill.");
	return { region: environment.region, bundle_sha: environment.bundle_sha };
}

/**
 * Stops: every create failing with "Drive not found". A box mounts its
 * bundle's agent-tools drive, which only a release publishes, per project.
 */
async function refuseMissingAgentToolsDrive(environment: {
	region: string;
	bundle_sha: string;
}) {
	const drive = sandboxAgentToolsDrive(
		environment.region,
		environment.bundle_sha,
	);
	const found = await Drive.get({
		token: env.VERCEL_SANDBOX_TOKEN,
		teamId: env.VERCEL_SANDBOX_TEAM_ID,
		projectId: env.VERCEL_SANDBOX_PROJECT_ID,
		name: drive,
	}).catch((error) => {
		if (error instanceof APIError && error.response.status === 404) return null;
		throw error;
	});
	if (!found)
		fail(
			`${drive} is not in ${env.VERCEL_SANDBOX_PROJECT_ID}. See the cloud-e2e-dev skill for dev-agent-tools ${environment.bundle_sha} ${environment.region}.`,
		);
	step(`${drive} is in ${env.VERCEL_SANDBOX_PROJECT_ID}`);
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

const [mode, ...extra] = process.argv.slice(2);
if (
	extra.length ||
	(mode !== undefined &&
		!["--check-database", "--check-access", "--repair-dev-login"].includes(
			mode,
		))
)
	fail(
		"expected no argument or one of --check-database, --check-access, --repair-dev-login",
	);
await refuseProductionDatabase();
if (mode === "--check-database") process.exit(0);
const api = env.NEXT_PUBLIC_API_URL ?? "";
if (!env.AUTUMN_SECRET_KEY?.startsWith("am_sk_test_"))
	fail(
		"set AUTUMN_SECRET_KEY to an Autumn sandbox key in .env and restart the dev API",
	);
if (mode === "--repair-dev-login") {
	devApiOrigin(api);
	await repairDevLogin().catch((error: unknown) =>
		fail(
			error instanceof LoginRepairError
				? error.message
				: "Could not restore Local Admin. Check the dev database connection, schema and write permissions.",
		),
	);
	process.exit(0);
}
const access = await checkDevAccess(api, ownsSession).catch((error: Error) =>
	fail(error.message),
);
await checkSandboxEntitlement(
	env.AUTUMN_SECRET_KEY,
	access.organizationId,
).catch((error: Error) => fail(error.message));
step(
	`Local Admin can list environments in organization ${access.organizationId}`,
);
if (mode === "--check-access") process.exit(0);
await refuseProductionGateSecret();
await refuseUnusableSandboxProject();
await refuseMissingAgentToolsDrive(await seedDevEnvironment(access));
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
