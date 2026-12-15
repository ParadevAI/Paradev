import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, openSync, readFileSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { homedir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import {
	type CloudAgentLaunch,
	describeCloudAgentLaunch,
	type PendingCloudAgentLaunch,
	readCloudAgentLaunch,
} from "@superset/shared/cloud-agent-launch";
import { parseGitHubRemote } from "@superset/shared/github-remote";
import { getDefaultTerminal } from "@superset/shared/project-config";
import {
	SANDBOX_PATHS,
	type SandboxRepository,
	sandboxCheckoutDir,
	sandboxRepositoriesSchema,
} from "@superset/shared/sandbox/contract";
import { eq } from "drizzle-orm";
import type { HostDb } from "../../db";
import { projects, workspaces } from "../../db/schema";
import { getTerminalBaseEnv, waitForTerminalBaseEnv } from "../../terminal/env";
import { reserveTerminal } from "../../terminal/reserved-terminals";
import { resolveLaunchShell } from "../../terminal/shell-launch";
import {
	createTerminalSessionInternal,
	isAgentTerminalAlive,
	isLiveTerminalSession,
} from "../../terminal/terminal";
import {
	chatLaunchTarget,
	runAgentInWorkspace,
} from "../../trpc/router/agents/agents";
import { importCloudAttachments } from "../../trpc/router/attachments/attachments";
import { createChatSessionInWorkspace } from "../../trpc/router/sessions/session-service";
import { ensurePresetRow } from "../../trpc/router/settings/agent-configs";
import type { HostServiceContext } from "../../types";
import { recordBootStamp } from "../boot-stamps";
import {
	getManagedEnv,
	waitForManagedEnv,
} from "../sandbox-managed-env/sandbox-managed-env.ts";
import {
	chainPhases,
	invalidConfigCommand,
	loadProjectConfig,
	type PhaseCommand,
	shellSingleQuote,
} from "../setup/config";
import {
	type PendingCloudLaunchReport,
	readPendingLaunchReport,
	withoutPendingLaunchReport,
	withPendingLaunchReport,
} from "./launchMarker";
import { buildStartHookEnv } from "./utils/buildStartHookEnv";
import { hookOutcomeLine } from "./utils/hookOutcomeLine";
import { seedSandboxAgents } from "./utils/seedSandboxAgents";
import { terminalFallbackMode } from "./utils/terminalFallbackMode";

/**
 * Makes a sandbox describe its own workspace, instead of being described from
 * outside.
 *
 * A cloud workspace's sandbox holds exactly one project and one workspace, and
 * both are known before it boots: they are what it was provisioned for. The
 * first version of this reached into the sandbox from the API afterwards —
 * write a seed script, run it against host.db with better-sqlite3, hope the
 * shapes still match. That put the schema in two places and made provisioning
 * a sequence of remote-exec steps that each needed a wait.
 *
 * Reading the same facts from the environment here is the same work with none
 * of the choreography: the API's whole job becomes "start a sandbox with these
 * env vars". Idempotent, so a restart is a no-op.
 */
export interface SandboxIdentity {
	workspaceId: string;
	workspaceName: string;
	projectName: string;
	branch: string;
	/** The directory the checkouts live under. */
	workspaceRoot: string;
	/**
	 * The primary repository's checkout: the one the workspace opens on and
	 * whose Paradev config the box acts on.
	 */
	worktreePath: string;
	/** Every checkout on the box, the primary first. */
	repositories: SandboxRepository[];
	/** The agent the workspace was created with, or null for an idle one. */
	launch: CloudAgentLaunch | null;
	/** Written once the launch has happened, so a restart never repeats it. */
	launchMarkerPath: string;
}

function readSandboxRepositories(raw: string | undefined): SandboxRepository[] {
	if (!raw) return [];
	let json: unknown;
	try {
		json = JSON.parse(raw);
	} catch {
		json = null;
	}
	const parsed = sandboxRepositoriesSchema.safeParse(json);
	if (!parsed.success) {
		console.warn(
			"[sandbox] SUPERSET_SANDBOX_REPOSITORIES is not a repository list",
		);
		return [];
	}
	return parsed.data;
}

export function readSandboxIdentity(
	env: NodeJS.ProcessEnv = process.env,
): SandboxIdentity | null {
	const workspaceId = env.SUPERSET_SANDBOX_WORKSPACE_ID;
	const root = env.SUPERSET_SANDBOX_WORKSPACE_PATH;
	if (!workspaceId || !root) return null;
	const repositories = readSandboxRepositories(
		env.SUPERSET_SANDBOX_REPOSITORIES,
	);
	const primary = repositories[0];
	if (!primary) return null;
	return {
		workspaceId,
		workspaceRoot: root,
		worktreePath: sandboxCheckoutDir(root, primary.path),
		repositories,
		// The API owns the workspace's name; the row here is scratch host-service
		// serves panes against, so it needs a name, not the name.
		workspaceName: "workspace",
		projectName: "project",
		branch: primary.branch,
		launch: readCloudAgentLaunch(env),
		launchMarkerPath: join(
			dirname(env.HOST_DB_PATH || SANDBOX_PATHS.hostDb),
			"agent-launched",
		),
	};
}

const START_HOOK_MARKER = join(SANDBOX_PATHS.run, "start-hook.pid");
const START_HOOK_LOG = join(SANDBOX_PATHS.logs, "start-hook.log");
/** Long enough for exec to fail, short enough that boot does not wait on it. */
const START_HOOK_SETTLE_MS = 3_000;

export type StartHookOutcome =
	| { started: true; pid: number; command: string }
	| {
			started: false;
			reason: "already-started" | "no-hook" | "failed";
			command?: string;
			exitCode?: number | null;
			log?: string;
	  };

/** What the hook is doing now, for `sandbox.status`. */
export type StartHookState =
	| { state: "none" }
	| { state: "running"; command: string; pid: number; since: number }
	| {
			state: "exited";
			command: string;
			exitCode: number | null;
			since: number;
			log: string;
	  };

let startHookState: StartHookState = { state: "none" };

export function getStartHookState(): StartHookState {
	return startHookState;
}

/** The tail of a hook's log, for a failure a person has to read. */
function readTail(path: string): string {
	try {
		return readFileSync(path, "utf8").slice(-4000);
	} catch {
		return "";
	}
}

export interface StartHookPlan {
	setup: string | null;
	run: PhaseCommand | null;
}

/**
 * Cloud boot: `[setup]`, then the default terminal, as two separate steps.
 * Exported for tests.
 */
export function startHookPlan(identity: SandboxIdentity): StartHookPlan {
	const root = identity.worktreePath;
	const config = loadProjectConfig({
		repoPath: root,
		projectId: identity.workspaceId,
	});
	if (!config) return { setup: null, run: null };
	if (config.kind === "invalid")
		return { setup: invalidConfigCommand(config), run: null };
	const setup = chainPhases([config.resolved.setup], root);
	const terminal = getDefaultTerminal(config.resolved);
	const setupDir = setup?.cwd ? resolve(root, setup.cwd) : root;
	return {
		setup:
			setup && setupDir !== root && existsSync(setupDir)
				? `(cd ${shellSingleQuote(setupDir)} && ${setup.command})`
				: (setup?.command ?? null),
		run: terminal ? chainPhases([terminal], root) : null,
	};
}

export interface StartHookFiles {
	marker: string;
	log: string;
	runTerminal: string;
	lastRunTerminal: string;
}

const START_HOOK_FILES: StartHookFiles = {
	marker: START_HOOK_MARKER,
	log: START_HOOK_LOG,
	runTerminal: join(SANDBOX_PATHS.run, "start-hook-run-terminal"),
	lastRunTerminal: SANDBOX_PATHS.lastRunTerminal,
};

type StartedRun = { terminalId: string; pid: number | null };
type StartRunError = { error: string; ended?: boolean };

export interface RunTerminalStarter {
	start(
		run: PhaseCommand,
		terminalId: string,
	): Promise<StartedRun | StartRunError>;
	isLive(terminalId: string): Promise<boolean>;
}

function readTerminalId(path: string): string | null {
	try {
		return readFileSync(path, "utf8").trim() || null;
	} catch {
		return null;
	}
}

function readRunTerminalId(files: StartHookFiles): string | null {
	return readTerminalId(files.runTerminal);
}

export function getStartHookRunTerminalId(
	files: StartHookFiles = START_HOOK_FILES,
): string | null {
	const terminalId = readRunTerminalId(files);
	return terminalId && isLiveTerminalSession(terminalId) ? terminalId : null;
}

async function launchShell(): Promise<string> {
	await waitForTerminalBaseEnv();
	return resolveLaunchShell(getTerminalBaseEnv());
}

function sessionRunTerminalStarter(
	ctx: Pick<HostServiceContext, "db" | "eventBus">,
	identity: SandboxIdentity,
): RunTerminalStarter {
	return {
		isLive: (terminalId) =>
			isAgentTerminalAlive({
				terminalId,
				workspaceId: identity.workspaceId,
				db: ctx.db,
				eventBus: ctx.eventBus,
			}),
		start: async (run, terminalId) => {
			const result = await createTerminalSessionInternal({
				terminalId,
				workspaceId: identity.workspaceId,
				db: ctx.db,
				eventBus: ctx.eventBus,
				initialCommand: closeOnSuccess(run.command, await launchShell()),
				...(run.cwd && { cwd: run.cwd }),
			});
			if ("error" in result)
				return {
					error: result.error,
					ended: result.kind === "SESSION_EXITED",
				};
			return { terminalId, pid: result.pty.pid };
		},
	};
}

/**
 * A start script that succeeds ends its shell, which closes its terminal and
 * tab; one that fails stays open on its error. The group is parsed whole
 * before it runs, so the script cannot read the `exit` from stdin, and a
 * trailing comment or newline in it ends on its own line.
 */
export function closeOnSuccess(command: string, shellPath: string): string {
	return basename(shellPath) === "fish"
		? `begin\n${command}\nend; and exit`
		: `( ${command}\n); [ $? -eq 0 ] && exit`;
}

/** Until the boot runner calls the start hook, which a failed checkout skips. */
const BOOT_RUN_WAIT_FOR_HOOK_MS = 2 * 60_000;
/** Long enough for a slow setup; past it, a waiting pane gets a plain shell. */
const BOOT_RUN_WAIT_FOR_SETUP_MS = 30 * 60_000;
let bootRunReservation: { terminalId: string; release: () => void } | null =
	null;

/**
 * Called before host-service listens. A pane that reattaches to the previous
 * boot's run terminal then waits for this boot's run, instead of respawning
 * the id as a shell the run command would have to be typed into.
 */
export function reserveBootRunTerminal(
	files: StartHookFiles = START_HOOK_FILES,
	ttlMs = BOOT_RUN_WAIT_FOR_HOOK_MS,
): void {
	if (readRunTerminalId(files)) return;
	const previous = readTerminalId(files.lastRunTerminal);
	if (previous)
		bootRunReservation = {
			terminalId: previous,
			release: reserveTerminal(previous, ttlMs),
		};
}

function extendBootRunReservation(ttlMs = BOOT_RUN_WAIT_FOR_SETUP_MS): void {
	if (!bootRunReservation) return;
	const { terminalId } = bootRunReservation;
	bootRunReservation = {
		terminalId,
		release: reserveTerminal(terminalId, ttlMs),
	};
}

function endBootRunReservation(): void {
	bootRunReservation?.release();
	bootRunReservation = null;
}

let runTerminalInFlight: Promise<StartedRun | { error: string }> | null = null;

function startRunTerminal(
	starter: RunTerminalStarter,
	files: StartHookFiles,
	run: PhaseCommand,
): Promise<StartedRun | { error: string }> {
	runTerminalInFlight ??= startRunTerminalOnce(starter, files, run).finally(
		() => {
			runTerminalInFlight = null;
			endBootRunReservation();
		},
	);
	return runTerminalInFlight;
}

async function startRunTerminalOnce(
	starter: RunTerminalStarter,
	files: StartHookFiles,
	run: PhaseCommand,
): Promise<StartedRun | { error: string }> {
	const existing = readRunTerminalId(files);
	if (existing && (await starter.isLive(existing)))
		return { terminalId: existing, pid: null };
	const previous = readTerminalId(files.lastRunTerminal);
	const reusable =
		previous && !(await starter.isLive(previous)) ? previous : null;
	let started = reusable ? await starter.start(run, reusable) : null;
	if (!started || ("error" in started && started.ended))
		started = await starter.start(run, crypto.randomUUID());
	if ("error" in started) {
		console.warn("[sandbox] run terminal not started", {
			error: started.error,
		});
		return started;
	}
	writeFileSync(files.runTerminal, `${started.terminalId}\n`);
	writeFileSync(files.lastRunTerminal, `${started.terminalId}\n`);
	return started;
}

function isProcessAlive(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return true;
	} catch {
		return false;
	}
}

const SETUP_EXIT_POLL_MS = 2_000;

/**
 * Runs the repository's `start` hook: the services a workspace needs on
 * every boot. The boot runner asks for it once host-service answers, the
 * managed environment has been pushed and the checkout is in; it runs here
 * because this process is the only one holding that environment, and the
 * variables never leave it. Once per boot: the marker lives in the run
 * directory the boot runner clears.
 */
export async function runSandboxStartHook(
	ctx: Pick<HostServiceContext, "db" | "eventBus">,
	identity: SandboxIdentity,
	options: {
		force?: boolean;
		files?: StartHookFiles;
		starter?: RunTerminalStarter;
	} = {},
): Promise<StartHookOutcome> {
	const files = options.files ?? START_HOOK_FILES;
	const starter = options.starter ?? sessionRunTerminalStarter(ctx, identity);
	// `force` re-runs setup after an archive hook raced an undo on this boot.
	if (!options.force && existsSync(files.marker))
		return { started: false, reason: "already-started" };
	const plan = startHookPlan(identity);
	if (!plan.run) endBootRunReservation();
	const startRun = async () => {
		if (plan.run) return startRunTerminal(starter, files, plan.run);
		endBootRunReservation();
		return null;
	};

	if (!plan.setup) {
		const started = await startRun();
		if (!started || !plan.run) return { started: false, reason: "no-hook" };
		if ("error" in started) {
			return {
				started: false,
				reason: "failed",
				command: plan.run.command,
				log: started.error,
			};
		}
		writeFileSync(files.marker, `${started.pid ?? ""}\n`);
		console.log(
			...hookOutcomeLine(
				"start",
				`running in terminal ${started.terminalId}`,
				plan.run.command,
			),
		);
		return {
			started: true,
			pid: started.pid ?? 0,
			command: plan.run.command,
		};
	}

	if (plan.run) extendBootRunReservation();
	const command = plan.setup;
	const log = openSync(files.log, "a");
	const child = spawn("bash", ["-lc", command], {
		cwd: identity.worktreePath,
		env: buildStartHookEnv(process.env, getManagedEnv()),
		stdio: ["ignore", log, log],
		detached: true,
	});
	child.unref();
	const pid = child.pid ?? 0;
	const since = Date.now();
	startHookState = { state: "running", command, pid, since };
	child.on("exit", (code, signal) => {
		const ms = Date.now() - since;
		recordBootStamp(
			code === 0
				? `hook.exited exit=0 ms=${ms}`
				: `hook.failed exit=${code ?? signal} ms=${ms}`,
		);
		startHookState = {
			state: "exited",
			command,
			exitCode: code,
			since: Date.now(),
			log: readTail(files.log),
		};
		startRun().catch((error) => {
			console.error("[sandbox] run terminal not started", error);
		});
	});

	// A command that daemonizes (tmux new-session -d) also exits at once, so
	// only a non-zero exit inside this window counts as a failure to start.
	const failure = await new Promise<number | null>((resolve) => {
		const timer = setTimeout(() => resolve(null), START_HOOK_SETTLE_MS);
		child.once("exit", (code) => {
			clearTimeout(timer);
			resolve(code ?? null);
		});
	});
	if (failure !== null && failure !== 0) {
		console.error(
			...hookOutcomeLine("start", `failed (exit ${failure})`, command),
		);
		return {
			started: false,
			reason: "failed",
			command,
			exitCode: failure,
			log: readTail(files.log),
		};
	}
	// Written only now: a hook that failed to start must be runnable again on
	// this boot, and the marker is what makes the next call a no-op.
	writeFileSync(files.marker, `${pid}\n`);
	console.log(...hookOutcomeLine("start", `running (pid ${pid})`, command));
	return { started: true, pid, command };
}

export async function resumeSandboxStartHookRun(
	ctx: Pick<HostServiceContext, "db" | "eventBus">,
	identity: SandboxIdentity,
	options: { files?: StartHookFiles; starter?: RunTerminalStarter } = {},
): Promise<void> {
	const files = options.files ?? START_HOOK_FILES;
	const starter = options.starter ?? sessionRunTerminalStarter(ctx, identity);
	const recorded = readRunTerminalId(files);
	if (recorded) {
		await starter.isLive(recorded);
		return;
	}
	if (!existsSync(files.marker)) return;
	const plan = startHookPlan(identity);
	if (!plan.run) {
		endBootRunReservation();
		return;
	}
	const setupPid = Number.parseInt(readFileSync(files.marker, "utf8"), 10);
	extendBootRunReservation();
	while (setupPid > 0 && isProcessAlive(setupPid)) {
		await new Promise((resolve) => setTimeout(resolve, SETUP_EXIT_POLL_MS));
	}
	await startRunTerminal(starter, files, plan.run);
}

/**
 * Claude Code stops on a "use this custom API key?" prompt the first time it
 * sees an `ANTHROPIC_API_KEY`, and a launch nobody is watching would sit on
 * it. The key reaches the sandbox from the environment's variables, so it is
 * approved here the way the prompt would record it: the last 20 characters
 * in `~/.claude.json`.
 */
function approveClaudeApiKey(): void {
	const key = process.env.ANTHROPIC_API_KEY;
	if (!key) return;
	const path = join(process.env.CLAUDE_CONFIG_DIR || homedir(), ".claude.json");
	let config: Record<string, unknown> = {};
	if (existsSync(path)) {
		try {
			const parsed: unknown = JSON.parse(readFileSync(path, "utf8"));
			if (!parsed || typeof parsed !== "object")
				throw new Error("not an object");
			config = parsed as Record<string, unknown>;
		} catch (error) {
			// Rewriting a file this process cannot read would destroy whatever
			// Claude keeps in it; leave the prompt to the person instead.
			console.warn(
				"[sandbox] not readable JSON, key not approved (path):",
				path,
				error,
			);
			return;
		}
	}
	const responses =
		config.customApiKeyResponses &&
		typeof config.customApiKeyResponses === "object"
			? (config.customApiKeyResponses as {
					approved?: unknown;
					rejected?: unknown;
				})
			: {};
	const approved = Array.isArray(responses.approved) ? responses.approved : [];
	const rejected = Array.isArray(responses.rejected) ? responses.rejected : [];
	const suffix = key.slice(-20);
	if (approved.includes(suffix)) return;
	config.customApiKeyResponses = {
		...responses,
		approved: [...approved, suffix],
		rejected: rejected.filter((entry) => entry !== suffix),
	};
	writeFileSync(path, JSON.stringify(config, null, 2));
}

/**
 * The launch a client can open a waiting pane for: promised a terminal id
 * and not yet claimed by `launchSandboxAgentOnce`.
 */
export async function readPendingSandboxLaunch(
	workspaceId: string,
	env: NodeJS.ProcessEnv = process.env,
): Promise<PendingCloudAgentLaunch | null> {
	if (env.SUPERSET_HOST_RUN_MODE !== "sandbox") return null;
	const identity = readSandboxIdentity(env);
	if (identity?.workspaceId !== workspaceId) return null;
	if (!identity.launch?.terminalId) return null;
	if (existsSync(identity.launchMarkerPath)) return null;
	const descriptor = await describeCloudAgentLaunch(identity.launch);
	return descriptor && { ...descriptor, prompt: identity.launch.prompt };
}

/**
 * Runs the agent the workspace was created with, once. The same code path a
 * local host takes for `agents.run`, so the terminal, session tracking and
 * pane seeding all behave the way they do on a laptop. Called after the
 * server is listening: launching needs the pty daemon and the event bus up.
 */
export async function launchSandboxAgentOnce(
	ctx: HostServiceContext,
	identity: SandboxIdentity,
): Promise<void> {
	if (existsSync(identity.launchMarkerPath)) {
		await flushPendingLaunchReport(ctx, identity);
		return;
	}
	if (!identity.launch) return;
	const { agent, prompt, model, effort, mode, attachmentFileIds, surface } =
		identity.launch;
	const launchedAs = identity.launch.terminalId
		? { terminalId: identity.launch.terminalId }
		: {};
	// The agent needs the environment the control plane pushes after boot and
	// the branch the boot runner is checking out beside us; both are seconds.
	const [pushed, checkedOut] = await Promise.all([
		waitForManagedEnv(120_000),
		waitForFlag(join(SANDBOX_PATHS.run, "checkout.ready"), 120_000),
	]);
	if (!pushed)
		console.warn("[sandbox] launching without a managed environment push");
	if (!checkedOut)
		console.warn("[sandbox] launching before the checkout reported ready");
	// Claimed before the launch, not after: a restart while the first launch
	// is still setting up its terminal would otherwise start a second one.
	// A failed launch gives the claim back so the next start retries.
	writeFileSync(
		identity.launchMarkerPath,
		`${agent} ${new Date().toISOString()}\n`,
	);
	try {
		ensurePresetRow(ctx.db, agent);
		if (agent === "claude") approveClaudeApiKey();
		// Images the composer sent with the prompt: the bytes live in cloud
		// storage because this box did not exist when they were uploaded.
		// A download that fails must not cost the launch its prompt.
		let attachmentIds: string[] | undefined;
		if (attachmentFileIds?.length) {
			try {
				const imported = await importCloudAttachments(ctx, attachmentFileIds);
				attachmentIds = imported.map((item) => item.attachmentId);
			} catch (error) {
				console.error("[sandbox] could not import prompt attachments", error);
			}
		}
		const chatTarget =
			surface === "chat"
				? chatLaunchTarget(ctx.db, {
						workspaceId: identity.workspaceId,
						agent,
						prompt,
						model,
						attachmentIds,
						surface: "chat",
					})
				: null;
		const useChat =
			chatTarget && ctx.runtime.chat?.()?.live.supports(chatTarget.harness);
		const report = useChat
			? await createChatSessionInWorkspace(
					ctx,
					{
						workspaceId: identity.workspaceId,
						agent,
						prompt,
						model,
						effort,
						mode,
						...(attachmentIds?.length ? { attachmentIds } : {}),
					},
					{ ...launchedAs, sessionId: identity.launch.sessionId },
				).then((session) => ({
					kind: "chat" as const,
					sessionId: session.sessionId,
					terminalId: session.terminalId,
				}))
			: await runAgentInWorkspace(
					ctx,
					{
						workspaceId: identity.workspaceId,
						agent,
						prompt,
						model,
						effort,
						mode: chatTarget ? terminalFallbackMode(agent, mode) : mode,
						...(attachmentIds?.length ? { attachmentIds } : {}),
					},
					launchedAs,
				).then((run) => ({
					kind: "terminal" as const,
					terminalId: run.sessionId,
				}));
		console.log(
			"[sandbox] launched (agent, workspace):",
			agent,
			identity.workspaceId,
		);
		await rememberLaunchReport(ctx, identity, report);
	} catch (error) {
		await rm(identity.launchMarkerPath, { force: true });
		console.error(
			"[sandbox] could not launch (agent, workspace):",
			agent,
			identity.workspaceId,
			error,
		);
	}
}

async function rememberLaunchReport(
	ctx: HostServiceContext,
	identity: SandboxIdentity,
	report:
		| { kind: "chat"; sessionId: string; terminalId: string }
		| { kind: "terminal"; terminalId: string },
): Promise<void> {
	const automationRunId = identity.launch?.automationRunId;
	if (!automationRunId) return;
	const pending: PendingCloudLaunchReport =
		report.kind === "chat"
			? { ...report, automationRunId }
			: { kind: "terminal", terminalId: report.terminalId, automationRunId };
	try {
		writeFileSync(
			identity.launchMarkerPath,
			withPendingLaunchReport(readMarker(identity.launchMarkerPath), pending),
		);
		await flushPendingLaunchReport(ctx, identity);
	} catch (error) {
		console.warn(
			"[sandbox] could not keep the launch report (workspace):",
			identity.workspaceId,
			error,
		);
	}
}

async function flushPendingLaunchReport(
	ctx: HostServiceContext,
	identity: SandboxIdentity,
): Promise<void> {
	const marker = readMarker(identity.launchMarkerPath);
	const pending = readPendingLaunchReport(marker);
	if (!pending) return;
	if (!(await reportLaunch(ctx, identity.workspaceId, pending))) return;
	writeFileSync(identity.launchMarkerPath, withoutPendingLaunchReport(marker));
}

function readMarker(path: string): string {
	try {
		return readFileSync(path, "utf8");
	} catch {
		return "";
	}
}

async function reportLaunch(
	ctx: HostServiceContext,
	workspaceId: string,
	report: PendingCloudLaunchReport,
): Promise<boolean> {
	try {
		await ctx.api.automation.reportCloudLaunch.mutate(report);
		return true;
	} catch (error) {
		console.warn(
			"[sandbox] could not report the launch (workspace):",
			workspaceId,
			error,
		);
		return false;
	}
}

async function waitForFlag(path: string, timeoutMs: number): Promise<boolean> {
	const deadline = Date.now() + timeoutMs;
	while (Date.now() < deadline) {
		if (existsSync(path)) return true;
		await new Promise((resolve) => setTimeout(resolve, 250));
	}
	return false;
}

/**
 * A cloud workspace's id names its primary checkout's row, which is what the
 * app opens; every other repository gets a row of its own with an id derived
 * from the workspace's, so a restart seeds the same ids.
 */
export function sandboxRepositoryWorkspaceId(
	workspaceId: string,
	path: string,
): string {
	const hash = createHash("sha256")
		.update(`${workspaceId}:${path}`)
		.digest("hex");
	return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-8${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

export function runSandboxSelfSeed(
	db: HostDb,
	identity: SandboxIdentity,
	agentDir?: string,
): void {
	seedSandboxAgents(db, identity.workspaceRoot, agentDir);
	const root = identity.workspaceRoot;
	const now = Date.now();
	identity.repositories.forEach((repo, index) => {
		const id =
			index === 0
				? identity.workspaceId
				: sandboxRepositoryWorkspaceId(identity.workspaceId, repo.path);
		const parsed = parseGitHubRemote(repo.url);
		const repoFields = parsed
			? {
					repoProvider: parsed.provider,
					repoOwner: parsed.owner,
					repoName: parsed.name,
					repoUrl: parsed.url,
					remoteName: "origin",
				}
			: {};
		const existing = db
			.select({ projectId: workspaces.projectId })
			.from(workspaces)
			.where(eq(workspaces.id, id))
			.get();
		if (existing) {
			// Boxes seeded before the repo identity was recorded.
			if (parsed && existing.projectId) {
				db.update(projects)
					.set({ ...repoFields, updatedAt: now })
					.where(eq(projects.id, existing.projectId))
					.run();
			}
			return;
		}
		const projectId = crypto.randomUUID();
		const worktreePath = sandboxCheckoutDir(root, repo.path);
		db.insert(projects)
			.values({
				id: projectId,
				repoPath: worktreePath,
				name: index === 0 ? identity.projectName : repo.path,
				...repoFields,
				createdAt: now,
				updatedAt: now,
			})
			.run();
		// type='local' because the checkout *is* the repo here — there is no
		// base repo it was branched from.
		db.insert(workspaces)
			.values({
				id,
				projectId,
				worktreePath,
				branch: repo.branch,
				name: index === 0 ? identity.workspaceName : repo.path,
				type: "local",
				createdAt: now,
				updatedAt: now,
			})
			.run();
	});
}
