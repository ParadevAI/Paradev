/**
 * Called directly rather than behind a provider interface: there is one
 * provider, so an interface would be a second thing to keep in sync with no
 * second implementation to justify it.
 *
 * The provider's part is compute, filesystem, the published ports and the
 * egress firewall. Ours is the box itself: identity written to a file, boot
 * started through the sandbox API with the host secret in its env, the
 * managed environment pushed into host-service once it answers, and a
 * ticket-checking gate in front of every port (`access.ts`).
 */

import { setTimeout as delay } from "node:timers/promises";
import * as Sentry from "@sentry/core";
import { GOLDEN_BOX_VCPUS } from "@superset/shared/billing";
import { SANDBOX_IMAGE_NAME } from "@superset/shared/constants";
import {
	type BootStamp,
	parseBootStamps,
} from "@superset/shared/sandbox/boot-stamps";
import {
	renderSandboxConf,
	SANDBOX_KINDS,
	SANDBOX_PATHS,
	SANDBOX_PORTS,
	SANDBOX_PUBLISHED_PORTS,
	SANDBOX_TAG_KEYS,
	SANDBOX_USER,
	type SandboxIdentity,
	sandboxAgentToolsDrive,
	sandboxTags,
} from "@superset/shared/sandbox/contract";
import {
	APIError,
	Drive,
	type NetworkPolicy,
	Sandbox,
	type SandboxMounts,
	type SandboxRegion,
	Snapshot,
} from "@vercel/sandbox";
import { env } from "../../env";
import { bootStampsFrom, type HostAnswer } from "./boot-trace";
import {
	BUILD_COMMANDS_DIR,
	buildCommandDir,
	detachedCommandScript,
	parseCommandState,
	quote,
	readCommandScript,
} from "./build-command";
import {
	CODEX_AUTH_PATH,
	CODEX_SYSTEM_CONFIG_PATH,
	type SandboxFile,
} from "./credentials";
import { isProductionDeployment } from "./environment-build/deployment";
import { IN_OVERLAY } from "./template-drive";

export const HOST_SERVICE_PORT = SANDBOX_PORTS.hostService;
/**
 * A session ends after this long; the workspace's files survive and the next
 * open resumes it. A workspace someone has open (`wakeSandbox`) or whose agent
 * is active (`topUpSandboxSession`) is extended before it gets there, so this
 * is really the idle stop.
 */
export const SESSION_TIMEOUT_MS = 15 * 60 * 1000;
/**
 * The expiry watch quiesces and stops an idle box itself (`stopIdleSandbox`);
 * Vercel's own timeout comes this much later, for a watch that never ran.
 */
export const IDLE_STOP_BACKSTOP_MS = 5 * 60 * 1000;
const PROVIDER_TIMEOUT_MS = SESSION_TIMEOUT_MS + IDLE_STOP_BACKSTOP_MS;
const MIN_TOP_UP_MS = 60 * 1000;
/** What host-service bundles that do not report their keepalive interval ping at. */
const LEGACY_KEEPALIVE_INTERVAL_MS = 15 * 60 * 1000;
const KEEPALIVE_MARGIN_MS = 5 * 60 * 1000;
/** 2 GB of memory per vCPU; disk is 64 GB regardless. */
export const MEMORY_MB_PER_VCPU = 2048;
const GOLDEN_SESSION_TIMEOUT_MS = 30 * 60 * 1000;
const BOOT_COMMAND = "/usr/local/bin/superset-boot";

/** How long an agent keepalive keeps a session running: past the box's next ping. */
export function keepaliveWindowMs(pingsEveryMs?: number): number {
	const interval = Math.min(
		pingsEveryMs ?? LEGACY_KEEPALIVE_INTERVAL_MS,
		LEGACY_KEEPALIVE_INTERVAL_MS,
	);
	return Math.max(SESSION_TIMEOUT_MS, interval + KEEPALIVE_MARGIN_MS);
}

function credentials() {
	return {
		token: env.VERCEL_SANDBOX_TOKEN,
		teamId: env.VERCEL_SANDBOX_TEAM_ID,
		projectId: env.VERCEL_SANDBOX_PROJECT_ID,
	};
}

function isNotFound(error: unknown): boolean {
	return error instanceof APIError && error.response.status === 404;
}

/**
 * The sandbox cannot serve this workspace again: deleted out from under the
 * row, or its snapshots expired so a stopped session has nothing to resume
 * from (the platform answers 410). The row is what the caller should fail.
 */
export class SandboxUnavailableError extends Error {
	constructor(
		readonly providerSandboxId: string,
		cause?: unknown,
	) {
		super(`Sandbox ${providerSandboxId} is unavailable`, { cause });
	}

	get snapshotExpired(): boolean {
		return this.cause instanceof APIError && this.cause.response.status === 410;
	}
}

function isUnavailable(error: unknown): boolean {
	return (
		error instanceof APIError &&
		(error.response.status === 404 || error.response.status === 410)
	);
}

/** Vercel starts a new session on every resume, so the id tells a stale record from a fresh one. */
function sessionIdOf(sandbox: Pick<Sandbox, "currentSession">): string | null {
	try {
		return sandbox.currentSession().sessionId;
	} catch {
		return null;
	}
}

/** The session ended under the call: the SDK's own resume-and-retry case. */
function isSessionStopped(error: unknown): boolean {
	if (!(error instanceof APIError)) return false;
	if (error.response.status === 410) return true;
	const code = (error.json as { error?: { code?: string } } | undefined)?.error
		?.code;
	return (
		error.response.status === 422 &&
		(code === "sandbox_stopping" || code === "sandbox_snapshotting")
	);
}

/**
 * Most of a handle's calls resume a stopped session and retry. Only a wake
 * or a create may do that, so every other caller gets the members that
 * cannot, and acts on a running session through `currentSession()`, whose
 * calls fail on a stopped one instead.
 */
type NonResumingSandbox = Pick<
	Sandbox,
	| "name"
	| "status"
	| "statusUpdatedAt"
	| "region"
	| "image"
	| "vcpus"
	| "expiresAt"
	| "currentSnapshotId"
	| "tags"
	| "domain"
	| "currentSession"
	| "update"
	| "stop"
	| "delete"
	| "listSessions"
>;

/** A handle whose calls resume a stopped session: for a wake or a create only. */
async function getSandboxToWake(
	name: string,
	onResume?: (sandbox: Sandbox) => Promise<void>,
): Promise<Sandbox | null> {
	try {
		return await Sandbox.get({
			...credentials(),
			name,
			resume: false,
			onResume,
		});
	} catch (error) {
		if (isNotFound(error)) return null;
		throw error;
	}
}

export const getSandbox: (name: string) => Promise<NonResumingSandbox | null> =
	getSandboxToWake;

export interface SandboxEnvironment {
	sourceKind: "image" | "fork";
	sourceRef: string;
	region: string;
}

/** Everything the box needs to become one workspace; nothing of it is a create-time env. */
export interface SandboxClaim {
	identity: SandboxIdentity;
	/** What the gate presents; travels only in the boot command's env. */
	hostSecret: string;
	managedEnv: Record<string, string>;
	networkPolicy: NetworkPolicy;
	/** Written before every boot: the creator's agent login files and the environment's config. */
	files?: SandboxFile[];
	/** Ports the environment's config asks to publish, beside the platform's. */
	ports?: readonly number[];
	vcpus: number;
	/** Set with the drive layout identity: the box keeps nothing, the drive everything. */
	workspaceDrive?: string;
}

function claimTags(
	kind: typeof SANDBOX_KINDS.workspace | typeof SANDBOX_KINDS.internal,
	identity: SandboxIdentity,
): Record<string, string> {
	const organizationId = identity.SUPERSET_SANDBOX_ORGANIZATION_ID;
	// An internal box's workspace id is made up for its boot, not a row.
	if (kind === SANDBOX_KINDS.internal)
		return sandboxTags({ kind, organizationId });
	return sandboxTags({
		kind,
		organizationId,
		workspaceId: identity.SUPERSET_SANDBOX_WORKSPACE_ID,
		userId: identity.SUPERSET_SANDBOX_CREATOR_USER_ID,
	});
}

function agentsMount(agentsDrive: string): SandboxMounts {
	return { [SANDBOX_PATHS.agents]: { drive: agentsDrive, mode: "snapshot" } };
}

function workspaceDriveMount(workspaceDrive: string): SandboxMounts {
	return {
		[SANDBOX_PATHS.workspaceDrive]: {
			drive: workspaceDrive,
			mode: "read-write",
		},
	};
}

/**
 * A drive already there is a re-delivered provision's own. With no template the drive starts empty.
 * `maxSize` only applies to an empty drive: Vercel's fork takes no size and keeps the template's.
 */
export async function forkWorkspaceDrive(
	template: string | null,
	workspaceDrive: string,
	region: string,
	maxSize?: number,
): Promise<void> {
	if (!template) {
		await Drive.getOrCreate({
			...credentials(),
			name: workspaceDrive,
			region: region as SandboxRegion,
			maxSize,
		});
		return;
	}
	const source = await Drive.get({ ...credentials(), name: template });
	await source.fork({ name: workspaceDrive }).catch((error) => {
		if (!(error instanceof APIError && error.response.status === 409)) {
			throw error;
		}
	});
}

const DRIVE_DETACH_POLL_MS = 200;
// A stop lets go of its drive after about 8 s; one that meets a box still frozen, after about 40 s.
const DRIVE_DETACH_TIMEOUT_MS = 60_000;

/** A session that stops keeps its drive attached while it flushes; a mount taken meanwhile reads a torn filesystem. */
export async function waitForDriveDetached(
	workspaceDrive: string,
	clock: WakeClock = systemClock,
	ownName?: string,
): Promise<boolean> {
	const deadline = clock.now() + DRIVE_DETACH_TIMEOUT_MS;
	for (;;) {
		const holder = (await findDrive(workspaceDrive))?.currentSandboxName;
		if (!holder || holder === ownName) return true;
		if (clock.now() >= deadline) return false;
		await clock.sleep(DRIVE_DETACH_POLL_MS);
	}
}

export function findDrive(
	name: string,
	signal?: AbortSignal,
): Promise<Drive | null> {
	return Drive.get({ ...credentials(), name, signal }).catch((error) => {
		if (isNotFound(error)) return null;
		throw error;
	});
}

function agentToolsUnavailable(
	drive: string,
	cause: unknown,
): CloudWorkspaceNotStartedError {
	Sentry.captureException(cause, {
		tags: { "sandbox.agent_tools_drive": drive },
	});
	return new CloudWorkspaceNotStartedError(cause);
}

function publishedPorts(extra: readonly number[] = []): number[] {
	return [...new Set([...SANDBOX_PUBLISHED_PORTS, ...extra])];
}

/**
 * The identity file, written before boot on every create and wake: what a
 * person can read on the box to see which workspace it is. A file rather
 * than a variable on the boot command, so it can hold whatever the box needs
 * without a size limit and so the runner's inputs never change shape.
 */
async function writeIdentity(
	sandbox: Sandbox,
	identity: SandboxIdentity,
	alongside: (SandboxFile & { mode: number })[] = [],
): Promise<void> {
	await sandbox.writeFiles([
		{
			path: SANDBOX_PATHS.conf,
			content: renderSandboxConf(identity),
			mode: 0o644,
		},
		...alongside,
	]);
}

/**
 * The agents' login files and the environment's config, on every wake
 * including one that finds the box serving: a sign-in or config saved since
 * the last boot has to reach the next agent or terminal started there. The
 * login files hold placeholders only.
 */
async function writeClaimFiles(
	sandbox: Pick<Sandbox, "writeFiles">,
	claim: Pick<SandboxClaim, "files" | "workspaceDrive">,
): Promise<void> {
	const files = claim.files ?? [];
	if (files.length === 0) return;
	await sandbox.writeFiles(claimFileWrites(files, claim.workspaceDrive));
}

/**
 * In the drive layout, home is bound from the drive only at boot, so a home
 * file is written to the drive itself.
 */
export function claimFileWrites(
	files: SandboxFile[],
	workspaceDrive: string | undefined,
): (SandboxFile & { mode: number })[] {
	const home = `${SANDBOX_PATHS.home}/`;
	return files.map((file) => ({
		...file,
		...(workspaceDrive && file.path.startsWith(home)
			? { path: `${SANDBOX_PATHS.driveHome}/${file.path.slice(home.length)}` }
			: {}),
		mode: 0o644,
	}));
}

/**
 * Starts boot: root, detached, with the host secret in the command's env and
 * nowhere else. The platform's own `sudo: true` resets the env; the image's
 * sudoers grants SETENV, so the secret crosses into root without touching
 * argv. The runner refuses to stack a second host-service on a live one, so
 * a wake that races a wake is harmless.
 */
async function runBoot(
	sandbox: Sandbox,
	hostSecret: string,
	bootId: string | null | undefined,
): Promise<void> {
	await sandbox.runCommand({
		cmd: "sudo",
		args: [
			"--preserve-env=HOST_SERVICE_SECRET,SUPERSET_SANDBOX_BOOT_ID",
			BOOT_COMMAND,
		],
		detached: true,
		env: {
			HOST_SERVICE_SECRET: hostSecret,
			...(bootId ? { SUPERSET_SANDBOX_BOOT_ID: bootId } : {}),
		},
	});
}

/**
 * Creates the sandbox, writes its identity and starts boot. Returns once the
 * sandbox's address exists, not once anything listens on it; `settleSandbox`
 * is how a caller waits for that. Idempotent on the name: a re-delivered
 * provision finds the sandbox it already made.
 */
export async function provisionSandbox(args: {
	name: string;
	environment: SandboxEnvironment;
	claim: SandboxClaim;
	kind?: Parameters<typeof claimTags>[0];
	bootId?: string | null;
}): Promise<{
	providerSandboxId: string;
	sandboxUrl: string;
	hostTarget: string;
	expiresAt: Date | null;
	sessionId: string | null;
}> {
	const kind = args.kind ?? SANDBOX_KINDS.workspace;
	const workspaceDrive = args.claim.workspaceDrive;
	const config = {
		...credentials(),
		name: args.name,
		ports: publishedPorts(args.claim.ports),
		timeout: PROVIDER_TIMEOUT_MS,
		env: {},
		networkPolicy: args.claim.networkPolicy,
		persistent: !workspaceDrive,
		// Vercel never expires a snapshot: the retention reaper decides when a box goes.
		snapshotExpiration: 0,
		keepLastSnapshots: { count: 1 },
		tags: claimTags(kind, args.claim.identity),
	};
	const mounts = {
		...agentsMount(
			sandboxAgentToolsDrive(
				args.environment.region,
				args.claim.identity.SUPERSET_BUNDLE_SHA,
			),
		),
		...(workspaceDrive ? workspaceDriveMount(workspaceDrive) : {}),
	};
	// What a fork onto a taken name does is not measured, so a fork still looks first.
	const existing =
		args.environment.sourceKind === "fork"
			? await getSandboxToWake(args.name)
			: null;
	const sandbox =
		existing ??
		(await Sentry.startSpan(
			{
				name:
					args.environment.sourceKind === "fork" ? "fork" : "create from image",
				op: "sandbox.provider",
				attributes: {
					"sandbox.name": args.name,
					"sandbox.source": args.environment.sourceRef,
					"sandbox.region": args.environment.region,
					"sandbox.vcpus": args.claim.vcpus,
				},
			},
			() =>
				args.environment.sourceKind === "fork"
					? // A fork copies the golden's region; a snapshot only exists where
						// it was taken.
						Sandbox.fork({
							...config,
							mounts,
							sourceSandbox: args.environment.sourceRef,
							resources: { vcpus: args.claim.vcpus },
						})
					: Sandbox.create({
							...config,
							mounts,
							image: args.environment.sourceRef,
							region: args.environment.region as SandboxRegion,
							resources: { vcpus: args.claim.vcpus },
						}),
		).catch(async (error) => {
			// A taken name answers 400 when the box exists and 409 while it is being made.
			if (!(error instanceof APIError)) throw error;
			const own = await getSandboxToWake(args.name);
			if (!own) throw error;
			return own;
		}));
	await Sentry.startSpan({ name: "start boot", op: "sandbox" }, async () => {
		await writeIdentity(
			sandbox,
			args.claim.identity,
			claimFileWrites(args.claim.files ?? [], workspaceDrive),
		);
		await runBoot(sandbox, args.claim.hostSecret, args.bootId);
	});
	return {
		providerSandboxId: args.name,
		sandboxUrl: sandbox.domain(HOST_SERVICE_PORT),
		hostTarget: sandbox.domain(HOST_SERVICE_PORT),
		expiresAt: sandbox.expiresAt ?? null,
		sessionId: sessionIdOf(sandbox),
	};
}

const HOST_READY_TIMEOUT_MS = 60_000;
const HOST_READY_POLL_MS = 100;
/** One probe's wait: host-service on a busy box answers late, not never. */
const HOST_PROBE_PATIENCE_MS = 10_000;
/** A wake not ready by then is our failure; past it users count the box as broken. */
export const WAKE_READY_DEADLINE_MS = 30_000;

/** Shown only as the generic message. Not a failed workspace: `failed` starts its deletion. */
export class CloudWorkspaceNotStartedError extends Error {
	constructor(cause?: unknown) {
		super("The cloud workspace could not start", { cause });
		this.name = "CloudWorkspaceNotStartedError";
	}
}

export const systemClock = {
	now: () => Date.now(),
	sleep: (ms: number) => delay(ms),
};
export type WakeClock = typeof systemClock;

/** The boot's phases only: the lines between the stamps are step output. */
export class SandboxNotReadyError extends Error {
	readonly lastPhase: string | null;

	constructor(providerSandboxId: string, bootStamps: BootStamp[] | null) {
		const start = bootStamps?.[0]?.at ?? 0;
		const reached = bootStamps
			? bootStamps
					.map((stamp) => `${stamp.phase} +${stamp.at - start}ms`)
					.join(", ") || "no phase"
			: "an unreadable boot log";
		super(
			`host-service in ${providerSandboxId} did not answer in time; the boot reached ${reached}`,
		);
		this.name = "SandboxNotReadyError";
		this.lastPhase = bootStamps?.at(-1)?.phase ?? null;
	}
}

async function readBoxBootStamps(name: string): Promise<BootStamp[] | null> {
	const sandbox = await getSandbox(name);
	const log = await sandbox
		?.currentSession()
		.readFileToBuffer(
			{ path: SANDBOX_PATHS.bootLog },
			{ signal: AbortSignal.timeout(10_000) },
		);
	return log ? parseBootStamps(log.toString("utf8")) : null;
}

function probeSignal(deadline: number, clock: WakeClock): AbortSignal {
	return AbortSignal.timeout(
		Math.max(1, Math.min(HOST_PROBE_PATIENCE_MS, deadline - clock.now())),
	);
}

/** Null once `deadline` passes without an answer. */
async function waitForHostService(
	target: string,
	deadline: number,
	clock: WakeClock,
): Promise<HostAnswer | null> {
	while (clock.now() < deadline) {
		const body: unknown = await fetch(`${target}/trpc/health.check`, {
			signal: probeSignal(deadline, clock),
		})
			.then((response) =>
				response.ok ? response.json().catch(() => ({})) : null,
			)
			.catch(() => null);
		if (body !== null) {
			return { stamps: bootStampsFrom(body), answeredAt: clock.now() };
		}
		if (clock.now() < deadline) await clock.sleep(HOST_READY_POLL_MS);
	}
	return null;
}

/**
 * The half of a wake after boot is fired: wait for host-service to answer,
 * then push the managed environment. What a create runs once its box is
 * booted, so it never re-runs the wake's own calls on a box it just made.
 */
export async function settleSandbox(args: {
	providerSandboxId: string;
	hostTarget: string;
	claim: SandboxClaim;
}): Promise<HostAnswer> {
	const answer = await waitForHostService(
		args.hostTarget,
		Date.now() + HOST_READY_TIMEOUT_MS,
		systemClock,
	);
	if (!answer) {
		throw new SandboxNotReadyError(
			args.providerSandboxId,
			await readBoxBootStamps(args.providerSandboxId).catch(() => null),
		);
	}
	await pushManagedEnv(
		args.hostTarget,
		args.claim.hostSecret,
		args.claim.managedEnv,
	);
	return answer;
}

export async function provisionOnDrive(args: {
	name: string;
	environment: SandboxEnvironment;
	claim: SandboxClaim & { workspaceDrive: string };
	clock?: WakeClock;
	bootId?: string | null;
}): Promise<{
	hostTarget: string;
	answer: HostAnswer;
	expiresAt: Date | null;
	sessionId: string | null;
}> {
	const clock = args.clock ?? systemClock;
	const drive = args.claim.workspaceDrive;
	const detached = await Sentry.startSpan(
		{ name: "wait for drive", op: "sandbox" },
		() => waitForDriveDetached(drive, clock, args.name),
	);
	if (!detached) {
		const holder = (await findDrive(drive))?.currentSandboxName;
		const status = holder && ((await getSandbox(holder))?.status ?? "gone");
		throw new CloudWorkspaceNotStartedError(
			`${drive} is still attached to ${holder} (${status})`,
		);
	}
	const box = await provisionSandbox(args).catch(async (error) => {
		const beingMade =
			error instanceof APIError &&
			(await findDrive(drive))?.currentSandboxName === args.name;
		if (!beingMade) throw error;
		const end = clock.now() + WAKE_READY_DEADLINE_MS;
		while (!(await getSandbox(args.name))) {
			if (clock.now() >= end) throw new CloudWorkspaceNotStartedError(error);
			await clock.sleep(DRIVE_DETACH_POLL_MS);
		}
		return provisionSandbox(args);
	});
	const answer = await settleSandbox({
		providerSandboxId: args.name,
		hostTarget: box.hostTarget,
		claim: args.claim,
	});
	return { ...box, answer };
}

/**
 * Replaces host-service's managed environment. Direct to the box with the
 * host secret, the way the gate would; superjson is host-service's wire
 * format, so the input is wrapped the way its client would wrap it.
 */
export async function pushManagedEnv(
	target: string,
	hostSecret: string,
	variables: Record<string, string>,
): Promise<void> {
	const response = await fetch(`${target}/trpc/sandbox.setEnvironment`, {
		method: "POST",
		headers: {
			authorization: `Bearer ${hostSecret}`,
			"content-type": "application/json",
		},
		body: JSON.stringify({ json: { variables } }),
		signal: AbortSignal.timeout(10_000),
	});
	if (!response.ok) {
		throw new Error(`sandbox.setEnvironment answered ${response.status}`);
	}
}

/**
 * Hands a running box its current rules, login files and managed environment,
 * waking nothing. A box that stops part way through is left stopped.
 */
export async function applyClaimInPlace(args: {
	providerSandboxId: string;
	claim: Pick<
		SandboxClaim,
		"networkPolicy" | "files" | "managedEnv" | "hostSecret" | "workspaceDrive"
	>;
}): Promise<"applied" | "not-running"> {
	const sandbox = await getSandbox(args.providerSandboxId);
	if (sandbox?.status !== "running") return "not-running";
	try {
		await sandbox.update({ networkPolicy: args.claim.networkPolicy });
		await writeClaimFiles(sandbox.currentSession(), args.claim);
		await pushManagedEnv(
			sandbox.domain(HOST_SERVICE_PORT),
			args.claim.hostSecret,
			args.claim.managedEnv,
		);
	} catch (error) {
		if (isSessionStopped(error)) return "not-running";
		const now = await getSandbox(args.providerSandboxId);
		if (now?.status !== "running") return "not-running";
		throw error;
	}
	return "applied";
}

/** The sandbox's addresses and whether a session is running, waking nothing. */
export async function describeSandbox(providerSandboxId: string): Promise<{
	hostTarget: string;
	running: boolean;
	starting: boolean;
	vcpus: number | undefined;
	/** When the running session ends unless extended; null when stopped. */
	expiresAt: Date | null;
	sessionId: string | null;
}> {
	try {
		const sandbox = await getSandbox(providerSandboxId);
		if (!sandbox) throw new SandboxUnavailableError(providerSandboxId);
		const running = sandbox.status === "running";
		return {
			hostTarget: sandbox.domain(HOST_SERVICE_PORT),
			running,
			starting: sandbox.status === "pending",
			// `sandbox.vcpus` is the configured size, which a running session does not pick up.
			vcpus: running ? sandbox.currentSession().vcpus : sandbox.vcpus,
			expiresAt: running ? (sandbox.expiresAt ?? null) : null,
			sessionId: sessionIdOf(sandbox),
		};
	} catch (error) {
		if (isUnavailable(error))
			throw new SandboxUnavailableError(providerSandboxId, error);
		throw error;
	}
}

/** How much to extend a session by so its idle stop is `windowMs` from now; 0 when it nearly is already. */
function extensionToEnd(expiresAt: Date | undefined, windowMs: number): number {
	const extension =
		Date.now() + windowMs + IDLE_STOP_BACKSTOP_MS - (expiresAt?.getTime() ?? 0);
	return extension > MIN_TOP_UP_MS ? extension : 0;
}

/**
 * Extends a running session so its idle stop is `windowMs` from now, or to
 * the plan's 24h session cap, which the provider refuses to pass; never
 * wakes a stopped one. Goes through the session:
 * `Sandbox.extendTimeout` resumes a session that stopped meanwhile.
 */
export async function topUpSandboxSession(
	providerSandboxId: string,
	windowMs = SESSION_TIMEOUT_MS,
): Promise<{ expiresAt: Date; sessionId: string | null } | null> {
	const sandbox = await getSandbox(providerSandboxId);
	if (sandbox?.status !== "running" || !sandbox.expiresAt) return null;
	const session = sandbox.currentSession();
	const extension = Math.min(
		extensionToEnd(sandbox.expiresAt, windowMs),
		SESSION_MAX_MS - session.timeout,
	);
	if (extension > 0) {
		try {
			await session.extendTimeout(extension);
		} catch (error) {
			if (isSessionStopped(error)) return null;
			throw error;
		}
	}
	return sandbox.expiresAt
		? { expiresAt: sandbox.expiresAt, sessionId: sessionIdOf(sandbox) }
		: null;
}

/** A command on a crashed box ends in a 500 after 4.5 to 6.7 s, or never. */
const CRASHED_COMMAND_MIN_MS = 2_000;

async function answersCommands(
	sandbox: Sandbox,
	clock: WakeClock,
): Promise<boolean> {
	const sentAt = clock.now();
	const answer = sandbox.runCommand({ cmd: "true" }).then(
		() => true,
		(error) => {
			const crashed =
				error instanceof APIError &&
				error.response.status === 500 &&
				clock.now() - sentAt >= CRASHED_COMMAND_MIN_MS;
			if (crashed) return false;
			throw error;
		},
	);
	answer.catch(() => {});
	return Promise.race([
		answer,
		clock.sleep(HOST_PROBE_PATIENCE_MS).then(() => false),
	]);
}

export class SandboxCrashedError extends Error {
	constructor(
		providerSandboxId: string,
		readonly verdict: { edge: string; edgeMs: number; probeMs: number },
	) {
		super(`Sandbox ${providerSandboxId} reads running but answers no command`);
		this.name = "SandboxCrashedError";
	}
}

/** Null when the answer says nothing: no answer, or an error from Vercel's edge. */
async function hostServiceAnswer(
	hostTarget: string,
	signal: AbortSignal,
): Promise<"serving" | "not listening" | null> {
	const response = await fetch(`${hostTarget}/trpc/health.check`, {
		signal,
	}).catch(() => null);
	if (response?.ok) return "serving";
	const edgeError = response?.headers.get("x-vercel-error");
	return edgeError === "SANDBOX_NOT_LISTENING" ? "not listening" : null;
}

/** A step that may resume the box: the first call on a stopped session does. */
function providerStep<T>(name: string, run: () => Promise<T>): Promise<T> {
	return Sentry.startSpan({ name, op: "sandbox.provider" }, run);
}

/** Never delays the wake; a missing size only leaves the attribute out. */
async function recordSnapshot(snapshotId: string | undefined): Promise<void> {
	const span = Sentry.getActiveSpan();
	if (!snapshotId || !span) return;
	span.setAttribute("sandbox.snapshot_id", snapshotId);
	const snapshot = await Snapshot.get({ ...credentials(), snapshotId }).catch(
		() => null,
	);
	if (snapshot) span.setAttribute("sandbox.snapshot_bytes", snapshot.sizeBytes);
}

/**
 * Brings a workspace's box to serving and returns once host-service answers.
 *
 * A stopped session is resumed by the boot command itself (runCommand resumes
 * before it runs); a running one is extended so an open workspace never hits
 * the idle stop. Either way the identity is rewritten (a bundle pin may have
 * moved), the credential rules are re-applied (a token may have aged), and
 * the managed environment is pushed again (a fresh session holds none).
 */
export async function wakeSandbox(args: {
	providerSandboxId: string;
	claim: SandboxClaim;
	/** A stopped box is left stopped, and the wake answers null. */
	onlyIfRunning?: boolean;
	/**
	 * Runs once the box is known to be stopped, before anything resumes it; or,
	 * for a box read running that a call here resumed (`resumedSession`), once
	 * those calls end.
	 */
	beforeResume?: (box: {
		memoryMb: number;
		vcpus: number;
		resumedSession?: { sessionId: string | null; expiresAt: Date | null };
	}) => Promise<void>;
	/** The boot `beforeResume` authorized, read when boot starts. */
	bootId?: () => string | null;
	clock?: WakeClock;
}): Promise<{
	hostTarget: string;
	/** The session was stopped, so every process on the box started from this claim. */
	booted: boolean;
	/** The boot command ran: the session was stopped, or host-service in it had stopped answering. */
	rebooted: boolean;
	answer: HostAnswer;
	expiresAt: Date | null;
	sessionId: string | null;
} | null> {
	const clock = args.clock ?? systemClock;
	const startedAt = clock.now();
	try {
		let wasRunning = false;
		let resumed = null as { vcpus: number; sessionId: string | null } | null;
		const sandbox = await providerStep("get box", () =>
			getSandboxToWake(args.providerSandboxId, async (box) => {
				if (!wasRunning) return;
				const session = box.currentSession();
				resumed = { vcpus: session.vcpus, sessionId: session.sessionId };
			}),
		);
		if (!sandbox) throw new SandboxUnavailableError(args.providerSandboxId);
		const snapshot = recordSnapshot(sandbox.currentSnapshotId);
		const hostTarget = sandbox.domain(HOST_SERVICE_PORT);
		wasRunning = sandbox.status === "running";
		if (args.onlyIfRunning && !wasRunning) return null;
		let vcpus = sandbox.vcpus ?? args.claim.vcpus;
		if (!wasRunning && vcpus !== args.claim.vcpus) {
			await Sentry.startSpan({ name: "resize", op: "sandbox.provider" }, () =>
				sandbox
					.update({ resources: { vcpus: args.claim.vcpus } })
					.then(() => {
						vcpus = args.claim.vcpus;
					})
					.catch((error) =>
						console.warn(
							`[sandbox] resize to ${args.claim.vcpus} vCPUs failed for ${args.providerSandboxId}`,
							error,
						),
					),
			);
		}
		if (!wasRunning && sandbox.timeout !== PROVIDER_TIMEOUT_MS) {
			// A resume reuses the timeout saved at create, so older boxes keep theirs.
			await providerStep("update timeout", () =>
				sandbox.update({ timeout: PROVIDER_TIMEOUT_MS }),
			).catch((error) =>
				console.warn(
					`[sandbox] timeout update failed for ${args.providerSandboxId}`,
					error,
				),
			);
		}
		const agentsDrive = sandboxAgentToolsDrive(
			sandbox.region,
			args.claim.identity.SUPERSET_BUNDLE_SHA,
		);
		// A box read running may have stopped already, and a call below then resumes it on these mounts.
		if (
			!wasRunning ||
			sandbox.mounts?.[SANDBOX_PATHS.agents]?.drive !== agentsDrive
		) {
			await providerStep("update mounts", () =>
				sandbox.update({
					mounts: { ...sandbox.mounts, ...agentsMount(agentsDrive) },
				}),
			).catch((error) => {
				if (!wasRunning) throw agentToolsUnavailable(agentsDrive, error);
				console.warn(
					`[sandbox] mounts update failed for ${args.providerSandboxId}`,
					error,
				);
			});
		}
		if (!wasRunning && args.beforeResume) {
			await args.beforeResume({ memoryMb: vcpus * MEMORY_MB_PER_VCPU, vcpus });
		}
		if (wasRunning) {
			const extension = extensionToEnd(sandbox.expiresAt, SESSION_TIMEOUT_MS);
			if (extension) {
				// The provider refuses an extension past the plan's 24h session cap.
				// The wake goes on: the session ends at its current expiry.
				await providerStep("extend session", () =>
					sandbox.extendTimeout(extension),
				).catch((error) =>
					console.warn(
						`[sandbox] session extension failed for workspace ${args.claim.identity.SUPERSET_SANDBOX_WORKSPACE_ID} (${args.providerSandboxId})`,
						error,
					),
				);
			}
		}
		const edgeAt = clock.now();
		const host = wasRunning
			? await providerStep("check host", () =>
					hostServiceAnswer(
						hostTarget,
						probeSignal(startedAt + WAKE_READY_DEADLINE_MS, clock),
					),
				)
			: null;
		const serving = host === "serving";
		const probeAt = clock.now();
		const dead =
			wasRunning &&
			!serving &&
			args.claim.workspaceDrive &&
			!(await providerStep("check commands", () =>
				answersCommands(sandbox, clock),
			));
		if (dead && host === "not listening") {
			throw new SandboxCrashedError(args.providerSandboxId, {
				edge: host,
				edgeMs: probeAt - edgeAt,
				probeMs: clock.now() - probeAt,
			});
		}
		if (dead) throw new CloudWorkspaceNotStartedError();
		// A box that is already serving needs neither a fresh identity file nor
		// another boot. The policy still goes out: a credential may have aged.
		await Sentry.startSpan(
			{ name: "apply claim", op: "sandbox.provider" },
			() =>
				Promise.all([
					sandbox
						.update({ networkPolicy: args.claim.networkPolicy })
						.catch((error) =>
							console.warn(
								`[sandbox] policy update failed for ${args.providerSandboxId}`,
								error,
							),
						),
					serving ? null : writeIdentity(sandbox, args.claim.identity),
					writeClaimFiles(sandbox, args.claim),
				]),
		);
		if (!serving) {
			await Sentry.startSpan({ name: "start boot", op: "sandbox" }, () =>
				runBoot(sandbox, args.claim.hostSecret, args.bootId?.()),
			);
		}
		if (resumed && args.beforeResume) {
			await args.beforeResume({
				memoryMb: resumed.vcpus * MEMORY_MB_PER_VCPU,
				vcpus: resumed.vcpus,
				resumedSession: {
					sessionId: resumed.sessionId,
					expiresAt: sandbox.expiresAt ?? null,
				},
			});
		}
		const answer = await Sentry.startSpan(
			{ name: "settle", op: "sandbox" },
			async () => {
				const ready = await waitForHostService(
					hostTarget,
					startedAt + WAKE_READY_DEADLINE_MS,
					clock,
				);
				if (!ready) {
					Sentry.captureMessage("cloud workspace wake missed its deadline", {
						level: "error",
						tags: {
							"sandbox.box": args.providerSandboxId,
							"sandbox.region": sandbox.region,
							"sandbox.vcpus": String(vcpus),
						},
						extra: { elapsedMs: clock.now() - startedAt },
					});
					throw new CloudWorkspaceNotStartedError();
				}
				await pushManagedEnv(
					hostTarget,
					args.claim.hostSecret,
					args.claim.managedEnv,
				);
				return ready;
			},
		);
		await snapshot;
		Sentry.getActiveSpan()?.setAttribute(
			"sandbox.session_id",
			sessionIdOf(sandbox) ?? "",
		);
		return {
			hostTarget,
			booted: !wasRunning,
			rebooted: !serving,
			answer,
			expiresAt: sandbox.expiresAt ?? null,
			sessionId: sessionIdOf(sandbox),
		};
	} catch (error) {
		if (args.onlyIfRunning && hasNothingToResume(error)) return null;
		if (isUnavailable(error))
			throw new SandboxUnavailableError(args.providerSandboxId, error);
		throw error;
	}
}

/** A box made without `persistent` stopped under the call, and the SDK tried to resume it. */
function hasNothingToResume(error: unknown): boolean {
	return (
		error instanceof APIError &&
		(error.response.status === 400 || error.response.status === 410) &&
		(error.json as { error?: { code?: string } } | undefined)?.error?.code ===
			"snapshot_not_found"
	);
}

/**
 * Identity a workspace writes for itself on boot. A golden must carry none of
 * it, or every fork would come up as the promoted workspace.
 */
export const INHERITED_IDENTITY = [
	SANDBOX_PATHS.conf,
	// A fork's logs start with its own boot, not the golden's.
	SANDBOX_PATHS.logs,
	SANDBOX_PATHS.hostDb,
	`${SANDBOX_PATHS.hostDb}-wal`,
	`${SANDBOX_PATHS.hostDb}-shm`,
	SANDBOX_PATHS.checkouts,
	`${SANDBOX_PATHS.state}/agent-launched`,
	`${SANDBOX_PATHS.state}/db-branch`,
	`${SANDBOX_PATHS.home}/.paradev/host`,
	// Boxes from before the home directory moved.
	`${SANDBOX_PATHS.home}/.superset/host`,
	`${SANDBOX_PATHS.home}/.gitconfig`,
	`${SANDBOX_PATHS.workspace}/.env`,
	CODEX_AUTH_PATH,
	CODEX_SYSTEM_CONFIG_PATH,
	// The saver's chats, shell history and MCP sign-ins; an organization environment would hand them to every member.
	`${SANDBOX_PATHS.home}/.claude/.credentials.json`,
	...[
		"projects",
		"sessions",
		"session-env",
		"file-history",
		"shell-snapshots",
		"todos",
		"paste-cache",
		"tasks",
		"plans",
		"transcripts",
		"backups",
		"history.jsonl",
	].map((name) => `${SANDBOX_PATHS.home}/.claude/${name}`),
	// Holds the saver's userID and machineID; boot seeds a clean one only while home-seeded does not list it.
	`${SANDBOX_PATHS.home}/.claude.json`,
	`${SANDBOX_PATHS.state}/home-seeded`,
	`${SANDBOX_PATHS.home}/.codex/sessions`,
	`${SANDBOX_PATHS.home}/.codex/history.jsonl`,
	`${SANDBOX_PATHS.home}/.local/share/opencode`,
	`${SANDBOX_PATHS.home}/.pi/agent/sessions`,
	`${SANDBOX_PATHS.home}/.zsh_history`,
	`${SANDBOX_PATHS.home}/.bash_history`,
];

const CLAUDE_SETTINGS_CREDENTIAL_KEYS = [
	"ANTHROPIC_API_KEY",
	"ANTHROPIC_AUTH_TOKEN",
	"CLAUDE_CODE_OAUTH_TOKEN",
];

/** Drops credential keys from a Claude settings.json in place, keeping its owner so agent-setup can still merge hooks; a file jq cannot parse is removed. */
export function stripClaudeSettingsCredentials(home: string): string {
	const keys = CLAUDE_SETTINGS_CREDENTIAL_KEYS.map((key) => `.${key}`).join(
		",",
	);
	const filter = `if (.env | type) == "object" then .env |= del(${keys}) else . end`;
	return `(f='${home}/.claude/settings.json'; if [ -f "$f" ]; then if jq '${filter}' "$f" > "$f.scrub" 2>/dev/null; then cat "$f.scrub" > "$f"; else rm -f "$f"; fi; rm -f "$f.scrub"; fi)`;
}

/** Removes what a box wrote for the workspace it was, so a fork starts clean. */
export async function stripWorkspaceIdentity(sandbox: Sandbox): Promise<void> {
	await sandbox.runCommand({
		cmd: "rm",
		args: ["-rf", ...INHERITED_IDENTITY],
		sudo: true,
	});
	await sandbox.runCommand({
		cmd: "sh",
		args: ["-c", stripClaudeSettingsCredentials(SANDBOX_PATHS.home)],
		sudo: true,
	});
}

const DRIVE_BINDS = [
	[SANDBOX_PATHS.state, SANDBOX_PATHS.driveState],
	[SANDBOX_PATHS.home, SANDBOX_PATHS.driveHome],
	[SANDBOX_PATHS.workspace, SANDBOX_PATHS.driveWorkspace],
] as const;

/** `INHERITED_IDENTITY` as a drive keeps it; the rest is on the box's own disk, which a fork does not get. */
export const DRIVE_INHERITED_IDENTITY = [
	...INHERITED_IDENTITY.flatMap((path) =>
		DRIVE_BINDS.flatMap(([boxPath, drivePath]) =>
			path === boxPath || path.startsWith(`${boxPath}/`)
				? [drivePath + path.slice(boxPath.length)]
				: [],
		),
	),
	SANDBOX_PATHS.workspaceDriveOwner,
];

/** A fork of a drive that a box holds is empty or stale, also after sync or fsfreeze. */
export async function stopForDriveFork(
	name: string,
): Promise<{ sessionId: string | null } | null> {
	const source = await getSandbox(name);
	if (source?.status !== "running") return null;
	const stopped = { sessionId: sessionIdOf(source) };
	await stopQuiesced(source);
	return stopped;
}

/** Null when a box took the drive before or during the fork: a wake does not wait for a save. */
export async function forkDetachedDrive(
	workspaceDrive: string,
	forkName: (region: string) => string,
	clock: WakeClock = systemClock,
): Promise<{ templateDrive: string; region: string } | null> {
	if (!(await waitForDriveDetached(workspaceDrive, clock))) return null;
	const drive = await Drive.get({ ...credentials(), name: workspaceDrive });
	const templateDrive = forkName(drive.region);
	await drive.fork({ name: templateDrive });
	if ((await findDrive(workspaceDrive))?.currentSandboxName) {
		await deleteOwnDrive(templateDrive);
		return null;
	}
	return { templateDrive, region: drive.region };
}

/** Removes the source workspace's identity from a drive fork, in an image box that never boots. */
export async function scrubTemplateDrive(args: {
	box: string;
	templateDrive: string;
	region: string;
	organizationId: string;
	environmentId: string;
	buildId: string;
}): Promise<void> {
	try {
		await createBuildBox({
			name: args.box,
			source: { kind: "image", region: args.region },
			networkPolicy: "deny-all",
			organizationId: args.organizationId,
			environmentId: args.environmentId,
			buildId: args.buildId,
			sessionTimeoutMs: 5 * 60 * 1000,
			templateDrive: args.templateDrive,
		});
		await runAsRoot(
			args.box,
			`rm -rf -- ${DRIVE_INHERITED_IDENTITY.join(" ")} && ${stripClaudeSettingsCredentials(SANDBOX_PATHS.driveHome)} && sync`,
		);
		await stopBuildBox(args.box);
	} finally {
		await deleteSandbox(args.box, { madeByCaller: true });
	}
	if (!(await waitForDriveDetached(args.templateDrive))) {
		throw new Error(`${args.templateDrive} is still attached`);
	}
}

/** False while a box still holds it. */
export async function deleteOwnDrive(name: string): Promise<boolean> {
	if (!(await waitForDriveDetached(name))) return false;
	return deleteDrive(name, { madeByCaller: true });
}

/** Returns the session it stopped. */
export async function stopAndSnapshot(
	name: string,
	{ waitForSnapshot = true }: { waitForSnapshot?: boolean } = {},
): Promise<{ sessionId: string | null }> {
	const sandbox = await getSandbox(name);
	if (!sandbox) throw new SandboxUnavailableError(name);
	const before = sandbox.currentSnapshotId;
	const sessionId = sessionIdOf(sandbox);
	if (sandbox.status === "running") await stopQuiesced(sandbox);
	else await sandbox.stop();
	if (waitForSnapshot) await waitForStopSnapshot(name, before);
	return { sessionId };
}

/**
 * A golden is a stopped sandbox whose current snapshot is what forks start
 * from. It is built from a snapshot of the source taken now (a fork alone
 * would start from the source's last stop) and created with an empty env.
 * Taking that snapshot ends the source's session. The source stays stopped:
 * the caller starts it again through a wake, which meters the new session.
 */
export async function promoteSandboxToEnvironment(args: {
	sourceSandbox: string;
	goldenName: string;
	organizationId: string;
	environmentId: string;
}): Promise<{
	goldenName: string;
	region: string;
	/** The session the snapshot ended; null when the source was not running. */
	stopped: { sessionId: string | null } | null;
}> {
	const source = await getSandbox(args.sourceSandbox);
	if (!source) throw new SandboxUnavailableError(args.sourceSandbox);
	const stopped =
		source.status === "running" ? { sessionId: sessionIdOf(source) } : null;
	const golden = await Sandbox.create({
		...credentials(),
		name: args.goldenName,
		source: { type: "snapshot", snapshotId: await snapshotNow(source) },
		ports: publishedPorts(),
		timeout: GOLDEN_SESSION_TIMEOUT_MS,
		region: source.region as SandboxRegion,
		...(source.vcpus ? { resources: { vcpus: source.vcpus } } : {}),
		env: {},
		persistent: true,
		snapshotExpiration: 0,
		keepLastSnapshots: { count: 1 },
		tags: sandboxTags({
			kind: SANDBOX_KINDS.environment,
			organizationId: args.organizationId,
			environmentId: args.environmentId,
		}),
	});
	await stripWorkspaceIdentity(golden);
	const created = golden.currentSnapshotId;
	await golden.stop();
	await waitForStopSnapshot(args.goldenName, created);
	return { goldenName: args.goldenName, region: source.region, stopped };
}

/**
 * A running box's disk, snapshotted now; a stopped box's disk is the snapshot
 * its stop took, so it is not resumed to take another.
 */
async function snapshotNow(source: NonResumingSandbox): Promise<string> {
	if (source.status === "running") {
		try {
			return (await source.currentSession().snapshot()).snapshotId;
		} catch (error) {
			if (!isSessionStopped(error)) throw error;
		}
	} else if (source.status === "stopped") {
		if (source.currentSnapshotId) return source.currentSnapshotId;
		throw new SandboxUnavailableError(source.name);
	} else if (source.status !== "stopping" && source.status !== "snapshotting") {
		throw new SandboxUnavailableError(source.name);
	}
	return waitForStopSnapshot(source.name, source.currentSnapshotId);
}

const STOP_POLL_MS = 500;

/**
 * stop() returns while the sandbox is still `stopping`; a fork taken before
 * the stop's snapshot is current boots from whatever was current before.
 */
async function waitForStopSnapshot(
	name: string,
	previous: string | undefined,
): Promise<string> {
	const deadline = Date.now() + 3 * 60 * 1000;
	while (Date.now() < deadline) {
		const sandbox = await getSandbox(name);
		if (!sandbox) throw new SandboxUnavailableError(name);
		const current = sandbox.currentSnapshotId;
		if (sandbox.status === "stopped" && current && current !== previous) {
			return current;
		}
		await delay(STOP_POLL_MS);
	}
	throw new Error(`${name} did not snapshot in time`);
}

/** Where an environment build's box starts: the current golden, or the image. */
export type BuildBoxSource =
	| { kind: "fork"; golden: string }
	| { kind: "image"; region: string };

/**
 * The box an environment build runs in. Never booted, so neither
 * host-service nor the repository's start hook runs. Its session ends on its
 * own if the workflow that drives it dies.
 */
export async function createBuildBox(args: {
	name: string;
	source: BuildBoxSource;
	networkPolicy: NetworkPolicy;
	organizationId: string;
	environmentId: string;
	buildId: string;
	sessionTimeoutMs: number;
	templateDrive?: string;
	/** The template the new one forks; with none it starts empty. */
	templateFrom?: string | null;
}): Promise<string | null> {
	const config = {
		...credentials(),
		name: args.name,
		timeout: args.sessionTimeoutMs,
		env: {},
		networkPolicy: args.networkPolicy,
		persistent: !args.templateDrive,
		snapshotExpiration: 0,
		keepLastSnapshots: { count: 1 },
		tags: sandboxTags({
			kind: SANDBOX_KINDS.environment,
			organizationId: args.organizationId,
			environmentId: args.environmentId,
			buildId: args.buildId,
		}),
		resources: { vcpus: GOLDEN_BOX_VCPUS },
	};
	const existing = await getSandbox(args.name);
	if (existing) return sessionIdOf(existing);
	if (args.source.kind === "fork") {
		return sessionIdOf(
			await Sandbox.fork({ ...config, sourceSandbox: args.source.golden }),
		);
	}
	if (args.templateDrive) {
		await forkWorkspaceDrive(
			args.templateFrom ?? null,
			args.templateDrive,
			args.source.region,
		);
	}
	return sessionIdOf(
		await Sandbox.create({
			...config,
			image: SANDBOX_IMAGE_NAME,
			region: args.source.region as SandboxRegion,
			...(args.templateDrive
				? { mounts: workspaceDriveMount(args.templateDrive) }
				: {}),
		}),
	);
}

/** What a build command left on the box; `exitCode` is null while it runs. */
export interface BuildCommandState {
	exitCode: number | null;
	tail: string;
}

/**
 * Starts a script detached and returns at once: the box runs it, not the
 * caller. Starting the same key again does not start a second copy.
 */
export async function startBuildCommand(args: {
	name: string;
	key: string;
	script: string;
	env: Record<string, string>;
	cwd?: string;
	timeoutSeconds: number;
	inOverlay?: boolean;
}): Promise<void> {
	const sandbox = await Sandbox.get({
		...credentials(),
		name: args.name,
		resume: false,
	});
	await sandbox.asUser(SANDBOX_USER).runCommand({
		cmd: "bash",
		args: [
			"-c",
			detachedCommandScript({
				dir: buildCommandDir(args.key),
				script:
					args.inOverlay && args.cwd
						? `cd ${quote(args.cwd)} || exit 1\n${args.script}`
						: args.script,
				timeoutSeconds: args.timeoutSeconds,
				...(args.inOverlay ? { runAs: IN_OVERLAY } : {}),
			}),
		],
		env: args.env,
		...(args.cwd && !args.inOverlay ? { cwd: args.cwd } : {}),
		detached: true,
	});
}

export async function readBuildCommand(args: {
	name: string;
	key: string;
}): Promise<BuildCommandState> {
	const sandbox = await Sandbox.get({
		...credentials(),
		name: args.name,
		resume: false,
	});
	const read = await sandbox.asUser(SANDBOX_USER).runCommand({
		cmd: "bash",
		args: ["-c", readCommandScript(buildCommandDir(args.key))],
	});
	return parseCommandState(await read.stdout());
}

export const ROOT_DISK_AGENTS_COMMAND = `ls -d /opt/codex /opt/pdev ${SANDBOX_PATHS.media}/claude-* ${SANDBOX_PATHS.steps}/install-agent-clis.version 2>/dev/null || true`;

/** The agent CLI paths on the box's own disk; empty when the disk is clean. */
export async function buildBoxRootDiskAgents(name: string): Promise<string> {
	const sandbox = await Sandbox.get({
		...credentials(),
		name,
		resume: false,
	});
	const read = await sandbox.runCommand({
		cmd: "bash",
		args: ["-c", ROOT_DISK_AGENTS_COMMAND],
	});
	return (await read.stdout()).trim();
}

export async function buildBoxSnapshotId(name: string): Promise<string | null> {
	const sandbox = await getSandbox(name);
	return sandbox?.currentSnapshotId ?? null;
}

/** Strips workspace identity and the build's own files, then stops; a box already stopping is left alone. */
export async function stopBuildBox(name: string): Promise<void> {
	const sandbox = await Sandbox.get({ ...credentials(), name, resume: false });
	if (sandbox.status !== "running") return;
	await stripWorkspaceIdentity(sandbox);
	await sandbox.runCommand({
		cmd: "rm",
		args: ["-rf", BUILD_COMMANDS_DIR],
		sudo: true,
	});
	await sandbox.stop();
}

export async function runAsRoot(name: string, script: string): Promise<void> {
	const sandbox = await Sandbox.get({ ...credentials(), name, resume: false });
	const run = await sandbox.runCommand({
		cmd: "bash",
		args: ["-c", script],
		sudo: true,
	});
	if (run.exitCode !== 0) {
		throw new Error(
			`${name} exited ${run.exitCode}: ${(await run.stderr()).slice(-500)}`,
		);
	}
}

export async function buildBoxStopped(name: string): Promise<boolean> {
	const sandbox = await Sandbox.get({ ...credentials(), name, resume: false });
	return sandbox.status === "stopped";
}

/** True once forks of the box start from the snapshot its stop took. */
export async function buildBoxSnapshotTaken(
	name: string,
	previous: string | null,
): Promise<boolean> {
	const sandbox = await Sandbox.get({ ...credentials(), name, resume: false });
	const current = sandbox.currentSnapshotId;
	return (
		sandbox.status === "stopped" && Boolean(current) && current !== previous
	);
}

export async function sandboxExists(
	providerSandboxId: string,
): Promise<boolean> {
	return (await getSandbox(providerSandboxId)) !== null;
}

/**
 * Returns the session that is now stopped: the one it stopped, or the one it
 * found stopped. `wasRunning`: this call sent the stop, and the session is
 * still stopping when it returns.
 */
export async function stopSandbox(
	providerSandboxId: string,
): Promise<{ sessionId: string | null; wasRunning: boolean }> {
	const sandbox = await getSandbox(providerSandboxId);
	if (!sandbox) return { sessionId: null, wasRunning: false };
	const sessionId = sessionIdOf(sandbox);
	const wasRunning = sandbox.status === "running";
	if (wasRunning) await stopQuiesced(sandbox);
	return { sessionId, wasRunning };
}

/** The point past which a session with Vercel expiry `expiresAt` is idle. */
export function idleStopAt(expiresAt: Date): Date {
	return new Date(expiresAt.getTime() - IDLE_STOP_BACKSTOP_MS);
}

/**
 * Stops a box whose idle stop has passed. Null when it is not running, or
 * when it was extended before or during the checkpoint: an open never meets
 * a stopped box.
 */
export async function stopIdleSandbox(
	providerSandboxId: string,
	clock: WakeClock = systemClock,
): Promise<{ sessionId: string | null } | null> {
	const idle = (box: NonResumingSandbox | null): box is NonResumingSandbox =>
		box?.status === "running" &&
		Boolean(box.expiresAt) &&
		idleStopAt(box.expiresAt as Date).getTime() <= clock.now();
	const sandbox = await getSandbox(providerSandboxId);
	if (!idle(sandbox)) return null;
	await checkpoint(sandbox.currentSession(), providerSandboxId);
	if (!idle(await getSandbox(providerSandboxId))) return null;
	await sandbox.stop();
	return { sessionId: sessionIdOf(sandbox) };
}

type QuiesceSession = Pick<ReturnType<Sandbox["currentSession"]>, "runCommand">;
type QuiesceDeadline = () => AbortSignal;

const QUIESCE_DEADLINE_MS = 15_000;
const quiesceDeadline: QuiesceDeadline = () =>
	AbortSignal.timeout(QUIESCE_DEADLINE_MS);

/**
 * Best effort, and never resumes a stopped session: a box that does not
 * answer in time is stopped as it is. True when the command ran and exited 0.
 */
async function quiesce(
	session: QuiesceSession,
	mode: "freeze" | "thaw",
	name: string,
	deadline = quiesceDeadline,
): Promise<boolean> {
	try {
		const done = await session.runCommand({
			cmd: SANDBOX_PATHS.quiesceCommand,
			args: [mode],
			sudo: true,
			signal: deadline(),
		});
		if (done.exitCode !== 0) {
			const stderr = await done.stderr().catch(() => "");
			console.warn(
				`[sandbox] quiesce ${mode} of ${name} exited ${done.exitCode}: ${stderr.slice(-500)}`,
			);
		}
		return done.exitCode === 0;
	} catch (error) {
		console.warn(`[sandbox] quiesce ${mode} of ${name} failed`, error);
		return false;
	}
}

/**
 * A freeze makes ext4 empty its journal. The thaw comes before the stop: a
 * stop of a frozen box under write load holds the drive for about 40 s. A
 * freeze that did not finish can still land, and a thaw would remove the
 * record its watchdog thaws from, so that box is left to the watchdog.
 */
async function checkpoint(
	session: QuiesceSession,
	name: string,
	deadline = quiesceDeadline,
): Promise<void> {
	if (await quiesce(session, "freeze", name, deadline)) {
		await quiesce(session, "thaw", name, deadline);
	}
}

/** Every stop we send: checkpoint the drive, then stop. */
export async function stopQuiesced(
	sandbox: Pick<NonResumingSandbox, "name" | "currentSession" | "stop">,
	deadline = quiesceDeadline,
): Promise<void> {
	await checkpoint(sandbox.currentSession(), sandbox.name, deadline);
	await sandbox.stop();
}

export interface BoxSession {
	id: string;
	memoryMb: number;
	vcpus: number;
	startedAt: number;
	endedAt: number | null;
	activeCpuMs: number | null;
	egressBytes: number | null;
	/** Vercel marked it failed or aborted; a timeout and our own stops both end as `stopped`. */
	crashed: boolean;
	/** Vercel ended it at its timeout, not on a stop request. */
	timedOut: boolean;
	hitSessionCap: boolean;
	/** Vercel sets `stopReason` only once the session has stopped. */
	stopping: boolean;
}

const SESSION_MAX_MS = 24 * 60 * 60 * 1000;
const LONGEST_EXTENSION_MS = keepaliveWindowMs();

const LIVE_STATUSES = new Set(["pending", "running"]);
const CRASHED_STATUSES = new Set(["failed", "aborted"]);
const STOPPING_STATUSES = new Set(["stopping", "snapshotting"]);
const SESSION_PAGE_SIZE = 20;

export function sessionEndedAt(session: {
	status: string;
	stoppedAt?: number;
	abortedAt?: number;
	requestedStopAt?: number;
	updatedAt: number;
}): number | null {
	if (LIVE_STATUSES.has(session.status)) return null;
	return (
		session.stoppedAt ??
		session.abortedAt ??
		session.requestedStopAt ??
		session.updatedAt
	);
}

interface RawSession {
	id: string;
	memory: number;
	vcpus: number;
	timeout: number;
	status: string;
	startedAt?: number;
	stoppedAt?: number;
	abortedAt?: number;
	requestedStopAt?: number;
	updatedAt: number;
	activeCpuDurationMs?: number;
	networkTransfer?: { ingress: number; egress: number };
	stopReason?: string;
}

function toBoxSession(session: RawSession): BoxSession | null {
	if (session.startedAt === undefined) return null;
	return {
		id: session.id,
		memoryMb: session.memory,
		vcpus: session.vcpus,
		startedAt: session.startedAt,
		endedAt: sessionEndedAt(session),
		activeCpuMs: session.activeCpuDurationMs ?? null,
		egressBytes: session.networkTransfer?.egress ?? null,
		crashed: CRASHED_STATUSES.has(session.status),
		timedOut: session.stopReason === "timeout",
		hitSessionCap:
			session.stopReason === "timeout" &&
			session.timeout + LONGEST_EXTENSION_MS > SESSION_MAX_MS,
		stopping: STOPPING_STATUSES.has(session.status),
	};
}

/**
 * The box's sessions that are live or ended at or after `since`, newest
 * first. Null when the sandbox no longer exists.
 */
export async function listSandboxSessions(
	providerSandboxId: string,
	since: number,
): Promise<BoxSession[] | null> {
	const sandbox = await getSandbox(providerSandboxId);
	if (!sandbox) return null;
	const sessions: BoxSession[] = [];
	for await (const raw of await sandbox.listSessions({
		sortOrder: "desc",
		limit: SESSION_PAGE_SIZE,
	})) {
		const session = toBoxSession(raw);
		if (!session) continue;
		if (session.endedAt !== null && session.endedAt < since) break;
		sessions.push(session);
	}
	return sessions;
}

/** Null when the sandbox no longer exists. */
export async function findSandboxSession(
	providerSandboxId: string,
	sessionId: string | null,
): Promise<{ session: BoxSession | null } | null> {
	const sandbox = await getSandbox(providerSandboxId);
	if (!sandbox) return null;
	for await (const raw of await sandbox.listSessions({
		sortOrder: "desc",
		limit: SESSION_PAGE_SIZE,
	})) {
		const session = toBoxSession(raw);
		if (session && (sessionId === null || session.id === sessionId)) {
			return { session };
		}
	}
	return { session: null };
}

const UNSETTLED_SANDBOX_STATUSES = new Set([
	"pending",
	"running",
	"stopping",
	"snapshotting",
]);

export interface ActiveWorkspaceSandbox {
	name: string;
	/** When the running session ends unless extended; null when it is not running. */
	expiresAt: Date | null;
	sessionId: string | null;
	starting: boolean;
}

export async function listActiveWorkspaceSandboxes(
	since: number,
): Promise<ActiveWorkspaceSandbox[]> {
	const found: ActiveWorkspaceSandbox[] = [];
	const oldestRunning = Date.now() - SESSION_MAX_MS;
	// Vercel's tag filter uses creation-order pagination instead of statusUpdatedAt.
	for await (const sandbox of await Sandbox.list({
		...credentials(),
		sortBy: "statusUpdatedAt",
		sortOrder: "desc",
	})) {
		const updatedAt = sandbox.statusUpdatedAt ?? sandbox.updatedAt;
		if (updatedAt < oldestRunning) break;
		if (sandbox.tags?.[SANDBOX_TAG_KEYS.kind] !== SANDBOX_KINDS.workspace) {
			continue;
		}
		if (UNSETTLED_SANDBOX_STATUSES.has(sandbox.status) || updatedAt >= since) {
			found.push({
				name: sandbox.name,
				expiresAt:
					sandbox.status === "running" && sandbox.expiresAt
						? new Date(sandbox.expiresAt)
						: null,
				sessionId: sandbox.currentSessionId ?? null,
				starting: sandbox.status === "pending",
			});
		}
	}
	return found;
}

export interface ListedSandbox {
	name: string;
	createdAt: number;
	movedAt?: number;
}

/** Every box in the project, whatever its status or database; throws if a page fails. */
export async function listProjectSandboxes(): Promise<ListedSandbox[]> {
	const sandboxes = await (
		await Sandbox.list({ ...credentials(), limit: 50 })
	).toArray();
	return sandboxes.map((sandbox) => {
		const movedAt = Number(sandbox.tags?.[SANDBOX_TAG_KEYS.movedAt]);
		return {
			name: sandbox.name,
			createdAt: sandbox.createdAt,
			...(movedAt ? { movedAt } : {}),
		};
	});
}

/** When the box was tagged as a moved workspace's rollback; undefined when it is not, or is gone. */
export async function sandboxMovedAt(
	name: string,
): Promise<number | undefined> {
	const movedAt = Number(
		(await getSandbox(name))?.tags?.[SANDBOX_TAG_KEYS.movedAt],
	);
	return movedAt || undefined;
}

/** Every drive in the project; throws if a page fails. */
export async function listProjectDrives(): Promise<
	Array<{ name: string; createdAt: number; currentSandboxName?: string }>
> {
	const drives = await (
		await Drive.list({ ...credentials(), limit: 50 })
	).toArray();
	return drives.map((drive) => ({
		name: drive.name,
		createdAt: drive.createdAt.getTime(),
		currentSandboxName: drive.currentSandboxName,
	}));
}

/**
 * Previews and local dev use production's Vercel project with rows copied
 * from its database, so outside production only what the caller made goes.
 */
function deleteAllowed(what: string, madeByCaller: boolean): boolean {
	if (madeByCaller || isProductionDeployment()) return true;
	console.log(`[sandbox] would delete ${what}: not a production deployment`);
	return false;
}

/** Throws while a box holds it; a drive already gone is the state we wanted. False when refused. */
export async function deleteDrive(
	name: string,
	{ madeByCaller = false }: { madeByCaller?: boolean } = {},
): Promise<boolean> {
	if (!deleteAllowed(`drive ${name}`, madeByCaller)) return false;
	await (await findDrive(name))?.delete();
	return true;
}

const ENDED_SANDBOX_STATUSES = new Set(["stopped", "failed", "aborted"]);
const SANDBOX_STOP_TIMEOUT_MS = 3 * 60 * 1000;

/** Vercel drops a session deleted before it ended from every listing, so its usage is never reported. */
async function endedSandbox(
	name: string,
	clock: WakeClock = systemClock,
): Promise<NonResumingSandbox | null> {
	const deadline = clock.now() + SANDBOX_STOP_TIMEOUT_MS;
	for (let stopSent = false; ; ) {
		const sandbox = await getSandbox(name);
		if (!sandbox || ENDED_SANDBOX_STATUSES.has(sandbox.status)) return sandbox;
		if (!stopSent && LIVE_STATUSES.has(sandbox.status)) {
			await sandbox.stop();
			stopSent = true;
			continue;
		}
		if (clock.now() >= deadline) throw new Error(`${name} did not stop`);
		await clock.sleep(STOP_POLL_MS);
	}
}

/**
 * A sandbox already gone is the state we wanted. False when refused or kept.
 * Stops the box and deletes it once its session has ended; throws when it does
 * not end in time. `madeByCaller`: this process or workflow made the box.
 * `beforeDelete` gets the box's session; its failure does not stop the delete.
 * `keepEndedWithinMs` leaves a box whose session ended less than that long ago
 * to the cleanup job.
 */
export async function deleteSandbox(
	providerSandboxId: string,
	{
		madeByCaller = false,
		beforeDelete,
		keepEndedWithinMs,
	}: {
		madeByCaller?: boolean;
		beforeDelete?: (sessionId: string) => Promise<unknown>;
		keepEndedWithinMs?: number;
	} = {},
	clock: WakeClock = systemClock,
): Promise<boolean> {
	if (!deleteAllowed(`box ${providerSandboxId}`, madeByCaller)) return false;
	const sandbox = await endedSandbox(providerSandboxId, clock);
	if (!sandbox) return true;
	const endedAt = sandbox.statusUpdatedAt?.getTime();
	if (
		keepEndedWithinMs !== undefined &&
		(endedAt === undefined || clock.now() - endedAt < keepEndedWithinMs)
	) {
		return false;
	}
	const sessionId = sessionIdOf(sandbox);
	if (sessionId && beforeDelete) {
		await beforeDelete(sessionId).catch((error: unknown) =>
			console.error(
				`[sandbox] could not record session ${sessionId} of ${providerSandboxId}`,
				error,
			),
		);
	}
	// Snapshots outlive a sandbox by default and keep billing storage.
	await sandbox.delete({ deleteOrphanSnapshots: true });
	return true;
}
