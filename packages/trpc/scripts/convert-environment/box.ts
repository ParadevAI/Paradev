import { parseBootStamps } from "@superset/shared/sandbox/boot-stamps";
import {
	renderSandboxConf,
	SANDBOX_CONTRACT_VERSION,
	SANDBOX_KINDS,
	SANDBOX_PATHS,
	sandboxTags,
} from "@superset/shared/sandbox/contract";
import {
	Sandbox,
	type SandboxMounts,
	type SandboxRegion,
} from "@vercel/sandbox";
import { env } from "../../src/env";
import { getSandbox } from "../../src/lib/sandbox/vercel";
import { createOwnScratch } from "./names";
import { patientFetch } from "./network";

const BOOT_LIMIT_MS = 3 * 60 * 1000;
export const SCRATCH_TIMEOUT_MS = 2 * 60 * 60 * 1000;
/** Longer than any one command: a command started with less than this left could outlive its session. */
export const KEEP_ALIVE_WINDOW_MS = 45 * 60 * 1000;
const MIN_TOP_UP_MS = 5 * 60 * 1000;
const EXTEND_RETRY_LEFT_MS = 10 * 60 * 1000;

export class SessionResumed extends Error {}

const sandboxFetch = patientFetch();

export const credentials = () => ({
	token: env.VERCEL_SANDBOX_TOKEN,
	teamId: env.VERCEL_SANDBOX_TEAM_ID,
	projectId: env.VERCEL_SANDBOX_PROJECT_ID,
	fetch: sandboxFetch,
});

/**
 * A scratch box is not persistent, so a resumed session starts from the image
 * with the run's files gone, and re-attaches the run's drive while the ended
 * session may still hold it.
 */
const box = (name: string) =>
	Sandbox.get({
		...credentials(),
		name,
		resume: false,
		onResume: async () => {
			throw new SessionResumed(
				`${name} resumed a new session: its session ended and the run's state on it is gone`,
			);
		},
	});

export function topUpFor(
	expiresAt: Date | undefined,
	now: number,
	windowMs = KEEP_ALIVE_WINDOW_MS,
): number {
	if (!expiresAt) return 0;
	const short = now + windowMs - expiresAt.getTime();
	return short > 0 ? Math.max(short, MIN_TOP_UP_MS) : 0;
}

/** A failed extend with time still left is retried by the next command instead of ending the run. */
export async function keepAlive(
	sandbox: Pick<Sandbox, "expiresAt" | "extendTimeout">,
	now = Date.now(),
): Promise<void> {
	const extension = topUpFor(sandbox.expiresAt, now);
	if (!extension) return;
	await sandbox.extendTimeout(extension).catch((error: unknown) => {
		const left = (sandbox.expiresAt?.getTime() ?? now) - now;
		if (error instanceof SessionResumed || left <= EXTEND_RETRY_LEFT_MS)
			throw error;
		console.warn(
			`extending the session failed with ${Math.round(left / 60_000)} min left: ${error instanceof Error ? error.message : String(error)}`,
		);
	});
}

export async function assertProject(expected: string): Promise<string> {
	const { token, teamId, projectId } = credentials();
	const res = await fetch(
		`https://api.vercel.com/v9/projects/${expected}?teamId=${teamId}`,
		{ headers: { authorization: `Bearer ${token}` } },
	);
	const body = (await res.json()) as { id?: string; name?: string };
	if (projectId !== expected || body.id !== expected) {
		throw new Error(
			`box project is ${projectId} (${body.id}), not ${expected}`,
		);
	}
	return body.name ?? "?";
}

export async function assertTargets(
	project: string | undefined,
	database: string | undefined,
): Promise<string> {
	if (!project || !database) {
		throw new Error("--project and --database are required");
	}
	const host = new URL(process.env.DATABASE_URL ?? "").hostname;
	const endpoint = host.split(".")[0]?.replace(/-pooler$/, "");
	if (endpoint !== database) {
		throw new Error(`DATABASE_URL is endpoint ${endpoint}, not ${database}`);
	}
	return `project ${project} (${await assertProject(project)})  database ${endpoint}`;
}

/** null when the API says it is not there; any other error is thrown, not taken as gone. */
export const unlessMissing = <T>(found: Promise<T>) =>
	found.catch((error) => {
		if (error?.response?.status === 404) return null;
		throw error;
	});

export const findBox = (name: string) =>
	unlessMissing(Sandbox.get({ ...credentials(), name, resume: false }));

export const imageDigest = (image: string | undefined) =>
	/sha256:[0-9a-f]{64}/.exec(image ?? "")?.[0] ?? null;

export const driveMount = (drive: string): SandboxMounts => ({
	[SANDBOX_PATHS.workspaceDrive]: { drive, mode: "read-write" },
});

export const agentsMount = (drive: string | null): SandboxMounts =>
	drive ? { [SANDBOX_PATHS.agents]: { drive, mode: "snapshot" } } : {};

/** No network: a golden's docker data may hold restart-always containers. */
export function createScratch(args: {
	name: string;
	/** The run's prefix: a name taken under it is this run's own box. */
	runPrefix: string;
	region: string;
	mounts: SandboxMounts;
	image?: string;
	golden?: string;
}): Promise<Sandbox> {
	const common = {
		...credentials(),
		timeout: SCRATCH_TIMEOUT_MS,
		env: {},
		persistent: false,
		resources: { vcpus: 4 },
		tags: sandboxTags({ kind: SANDBOX_KINDS.internal }),
		name: args.name,
		mounts: args.mounts,
		networkPolicy: "deny-all" as const,
	};
	return createOwnScratch(
		args.name,
		args.runPrefix,
		() =>
			args.golden
				? Sandbox.fork({ ...common, sourceSandbox: args.golden })
				: Sandbox.create({
						...common,
						image: args.image,
						region: args.region as SandboxRegion,
					}),
		async () => {
			await waitStatus(args.name, "running");
			return box(args.name);
		},
	);
}

/** `safeToRepeat` starts it detached, so a request a network drop cut off may be sent again. */
export async function mustRun(
	name: string,
	script: string,
	{ safeToRepeat = false } = {},
): Promise<string> {
	const sandbox = await box(name);
	await keepAlive(sandbox);
	const command = { cmd: "bash", args: ["-c", script], sudo: true };
	const done = safeToRepeat
		? await (await sandbox.runCommand({ ...command, detached: true })).wait()
		: await sandbox.runCommand(command);
	if (done.exitCode !== 0) {
		throw new Error(
			`${name} exited ${done.exitCode}: ${(await done.stderr()).slice(-800)}`,
		);
	}
	return done.stdout();
}

/** Writes through /tmp, then moves it as root, so the target may be root-owned. */
export async function upload(
	name: string,
	path: string,
	content: Buffer,
	mode = 0o644,
): Promise<void> {
	const staged = `/tmp/convert-${crypto.randomUUID()}`;
	await (await box(name)).writeFiles([{ path: staged, content, mode }]);
	await mustRun(name, `install -D -m ${mode.toString(8)} ${staged} '${path}'`);
}

export async function download(name: string, path: string): Promise<Buffer> {
	const encoded = await mustRun(name, `gzip -c '${path}' | base64 -w0`);
	return Buffer.from(Bun.gunzipSync(Buffer.from(encoded, "base64")));
}

export async function waitStatus(
	name: string,
	wanted: "running" | "stopped",
): Promise<void> {
	const deadline = Date.now() + 5 * 60 * 1000;
	for (;;) {
		const status = (await getSandbox(name))?.status;
		if (status === wanted) return;
		if (Date.now() > deadline) throw new Error(`${name} is ${status}`);
		await Bun.sleep(2000);
	}
}

export function identity(args: {
	bundleSha: string;
	organizationId: string;
	/** null boots with no checkout, as a workspace of an environment with no repository does. */
	repositoryUrl: string | null;
	branch: string;
	overlay: boolean;
}): string {
	return renderSandboxConf({
		SUPERSET_SANDBOX_CONTRACT: String(SANDBOX_CONTRACT_VERSION) as "1",
		SUPERSET_BUNDLE_SHA: args.bundleSha,
		SUPERSET_API_URL: "https://api.convert-check.invalid",
		SUPERSET_SANDBOX_WORKSPACE_ID: crypto.randomUUID(),
		SUPERSET_SANDBOX_ORGANIZATION_ID: args.organizationId,
		SUPERSET_SANDBOX_REPOSITORIES: JSON.stringify(
			args.repositoryUrl
				? [{ url: args.repositoryUrl, branch: args.branch, path: "." }]
				: [],
		),
		SUPERSET_SANDBOX_IMAGE_TAG: "superset-hostsvc",
		SUPERSET_SANDBOX_PROVIDER: "vercel",
		HOST_SERVICE_SAZABI_SENTRY_DSN: "https://sazabi@intake.sazabi.invalid/0",
		HOST_SERVICE_SAZABI_OTLP_URL: "https://otlp.convert-check.invalid",
		...(args.overlay ? { SUPERSET_SANDBOX_OVERLAY: "1" as const } : {}),
	});
}

/** Boots as a workspace create does; resolves with boot.start to boot.done in ms. */
export async function boot(name: string, conf: string): Promise<number> {
	const sandbox = await box(name);
	await sandbox.writeFiles([
		{ path: SANDBOX_PATHS.conf, content: Buffer.from(conf), mode: 0o644 },
	]);
	await sandbox.runCommand({
		cmd: "sudo",
		args: [
			"--preserve-env=HOST_SERVICE_SECRET",
			"/usr/local/bin/superset-boot",
		],
		detached: true,
		env: { HOST_SERVICE_SECRET: crypto.randomUUID() },
	});
	const deadline = Date.now() + BOOT_LIMIT_MS;
	for (;;) {
		const log = await mustRun(name, `cat ${SANDBOX_PATHS.bootLog} || true`);
		const at = (phase: string) =>
			parseBootStamps(log).find((stamp) => stamp.phase === phase)?.at;
		const [start, done] = [at("boot.start"), at("boot.done")];
		if (start !== undefined && done !== undefined) return done - start;
		if (at("boot.refused") !== undefined || Date.now() > deadline) {
			throw new Error(`${name} did not boot: ${log.slice(-600)}`);
		}
		await Bun.sleep(2000);
	}
}
