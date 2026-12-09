import { parseBootStamps } from "@superset/shared/sandbox/boot-stamps";
import {
	renderSandboxConf,
	SANDBOX_CONTRACT_VERSION,
	SANDBOX_KINDS,
	SANDBOX_PATHS,
	sandboxTags,
} from "@superset/shared/sandbox/contract";
import {
	type NetworkPolicy,
	Sandbox,
	type SandboxMounts,
	type SandboxRegion,
} from "@vercel/sandbox";
import { env } from "../../src/env";
import { getSandbox } from "../../src/lib/sandbox/vercel";

const BOX_TIMEOUT_MS = 60 * 60 * 1000;
const BOOT_LIMIT_MS = 3 * 60 * 1000;

export function credentials() {
	return {
		token: env.VERCEL_SANDBOX_TOKEN,
		teamId: env.VERCEL_SANDBOX_TEAM_ID,
		projectId: env.VERCEL_SANDBOX_PROJECT_ID,
	};
}

/** Scratch boxes are platform cost, never the customer's: a fork would otherwise keep the golden's tags. */
const scratchBox = {
	timeout: BOX_TIMEOUT_MS,
	env: {},
	persistent: false,
	resources: { vcpus: 4 },
	tags: sandboxTags({ kind: SANDBOX_KINDS.internal }),
};

/** The project's name; throws unless the token reaches exactly this project. */
export async function assertProject(expected: string): Promise<string> {
	const { token, teamId, projectId } = credentials();
	if (projectId !== expected) {
		throw new Error(
			`VERCEL_SANDBOX_PROJECT_ID is ${projectId}, not ${expected}`,
		);
	}
	const res = await fetch(
		`https://api.vercel.com/v9/projects/${expected}?teamId=${teamId}`,
		{ headers: { authorization: `Bearer ${token}` } },
	);
	const body = (await res.json()) as { id?: string; name?: string };
	if (body.id !== expected) {
		throw new Error(`project check failed: ${res.status} ${body.id}`);
	}
	return body.name ?? "?";
}

export function imageDigest(image: string | undefined): string | null {
	return /sha256:[0-9a-f]{64}/.exec(image ?? "")?.[0] ?? null;
}

export function driveMount(drive: string): SandboxMounts {
	return { [SANDBOX_PATHS.workspaceDrive]: { drive, mode: "read-write" } };
}

export function agentsMount(drive: string | null): SandboxMounts {
	return drive ? { [SANDBOX_PATHS.agents]: { drive, mode: "snapshot" } } : {};
}

export function createImageBox(args: {
	name: string;
	image: string;
	region: string;
	mounts: SandboxMounts;
	networkPolicy?: NetworkPolicy;
}): Promise<Sandbox> {
	return Sandbox.create({
		...credentials(),
		...scratchBox,
		name: args.name,
		image: args.image,
		region: args.region as SandboxRegion,
		mounts: args.mounts,
		...(args.networkPolicy ? { networkPolicy: args.networkPolicy } : {}),
	});
}

/** A fork of the golden that never boots: its disk is the golden's as saved. */
export function forkGolden(args: {
	name: string;
	golden: string;
	drive: string;
}): Promise<Sandbox> {
	return Sandbox.fork({
		...credentials(),
		...scratchBox,
		name: args.name,
		sourceSandbox: args.golden,
		networkPolicy: "deny-all",
		mounts: driveMount(args.drive),
	});
}

export async function run(
	name: string,
	script: string,
): Promise<{ exitCode: number; stdout: string; stderr: string }> {
	const box = await Sandbox.get({ ...credentials(), name, resume: false });
	const done = await box.runCommand({
		cmd: "bash",
		args: ["-c", script],
		sudo: true,
	});
	return {
		exitCode: done.exitCode,
		stdout: await done.stdout(),
		stderr: await done.stderr(),
	};
}

export async function mustRun(name: string, script: string): Promise<string> {
	const done = await run(name, script);
	if (done.exitCode !== 0) {
		throw new Error(
			`${name} exited ${done.exitCode}: ${done.stderr.slice(-800)}`,
		);
	}
	return done.stdout;
}

/** Writes through /tmp, then moves it as root, so the target may be root-owned. */
export async function upload(
	name: string,
	path: string,
	content: Buffer,
	mode = 0o644,
): Promise<void> {
	const box = await Sandbox.get({ ...credentials(), name, resume: false });
	const staged = `/tmp/convert-${crypto.randomUUID()}`;
	await box.writeFiles([{ path: staged, content, mode }]);
	await mustRun(
		name,
		`install -D -m ${mode.toString(8)} ${staged} '${path}' && rm -f ${staged}`,
	);
}

export async function download(name: string, path: string): Promise<Buffer> {
	const encoded = await mustRun(name, `gzip -c '${path}' | base64 -w0`);
	return Buffer.from(Bun.gunzipSync(Buffer.from(encoded, "base64")));
}

export async function waitStatus(
	name: string,
	wanted: "running" | "stopped",
	limitMs = 5 * 60 * 1000,
): Promise<void> {
	const deadline = Date.now() + limitMs;
	for (;;) {
		const box = await getSandbox(name);
		if (box?.status === wanted) return;
		if (Date.now() > deadline) {
			throw new Error(`${name} is ${box?.status ?? "absent"}, not ${wanted}`);
		}
		await Bun.sleep(2000);
	}
}

export function identity(args: {
	bundleSha: string;
	organizationId: string;
	repositoryUrl: string;
	branch: string;
	overlay: boolean;
}): string {
	return renderSandboxConf({
		SUPERSET_SANDBOX_CONTRACT: String(SANDBOX_CONTRACT_VERSION) as "1",
		SUPERSET_BUNDLE_SHA: args.bundleSha,
		SUPERSET_API_URL: "https://api.convert-check.invalid",
		SUPERSET_SANDBOX_WORKSPACE_ID: crypto.randomUUID(),
		SUPERSET_SANDBOX_ORGANIZATION_ID: args.organizationId,
		SUPERSET_SANDBOX_REPOSITORIES: JSON.stringify([
			{ url: args.repositoryUrl, branch: args.branch, path: "." },
		]),
		SUPERSET_SANDBOX_IMAGE_TAG: "superset-hostsvc",
		SUPERSET_SANDBOX_PROVIDER: "vercel",
		HOST_SERVICE_SAZABI_SENTRY_DSN: "https://sazabi@intake.sazabi.invalid/0",
		HOST_SERVICE_SAZABI_OTLP_URL: "https://otlp.convert-check.invalid",
		...(args.overlay ? { SUPERSET_SANDBOX_OVERLAY: "1" as const } : {}),
	});
}

/** Boots as a workspace create does; resolves with boot.start to boot.done in ms. */
export async function boot(name: string, conf: string): Promise<number> {
	const box = await Sandbox.get({ ...credentials(), name, resume: false });
	await box.writeFiles([
		{ path: SANDBOX_PATHS.conf, content: Buffer.from(conf), mode: 0o644 },
	]);
	await box.runCommand({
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
		const log = await mustRun(
			name,
			`cat ${SANDBOX_PATHS.bootLog} 2>/dev/null || true`,
		);
		const stamps = parseBootStamps(log);
		const at = (phase: string) =>
			stamps.find((stamp) => stamp.phase === phase)?.at;
		const start = at("boot.start");
		const done = at("boot.done");
		if (start !== undefined && done !== undefined) return done - start;
		if (at("boot.refused") !== undefined || Date.now() > deadline) {
			throw new Error(`${name} did not boot: ${log.slice(-600)}`);
		}
		await Bun.sleep(2000);
	}
}
