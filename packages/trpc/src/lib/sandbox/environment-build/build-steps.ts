import {
	DRIVE_VERSION,
	type SelectEnvironmentBuild,
} from "@superset/db/schema";
import { BUILD_ERRORS } from "@superset/shared/sandbox/build-errors";
import {
	SANDBOX_PATHS,
	SANDBOX_TEMPLATE_DRIVE_PATTERN,
	sandboxCheckoutDir,
	sandboxTemplateDrive,
} from "@superset/shared/sandbox/contract";
import { FatalError } from "workflow";
import { organizationWorkspaceDriveBytes } from "../../billing/plan";
import { logControl } from "../../control-log";
import {
	SEAL_TEMPLATE_SCRIPT,
	TEMPLATE_LAYOUT_SCRIPT,
} from "../template-drive";
import {
	type BuildBoxSource,
	type BuildCommandState,
	buildBoxRootDiskAgents,
	buildBoxSnapshotId,
	buildBoxSnapshotTaken,
	buildBoxStopped,
	createBuildBox,
	deleteDrive,
	deleteSandbox,
	readBuildCommand,
	runAsRoot,
	startBuildCommand,
	stopBuildBox,
	waitForDriveDetached,
} from "../vercel";
import {
	BOX_READY_MS,
	BuildFailure,
	buildBoxName,
	buildBoxNameFor,
	freshBuildBoxName,
	prepareBuild,
	templateBoxName,
	within,
} from "./environment-build";
import { BUILD_LIMIT_MS } from "./limits";
import { checkoutScript } from "./policy";
import { pruneGoldens } from "./prune";
import {
	failBuild,
	loadBuild,
	markBuildFresh,
	newWorkspaceTemplate,
	recordBuildCommit,
	recordBuildSandbox,
	recordBuildSession,
	succeedBuild,
} from "./store";

export type BuildCommandKey = "checkout" | "install";

const NOT_RUNNING = BUILD_ERRORS.notRunning;

function scopeOf(build: SelectEnvironmentBuild) {
	return {
		buildId: build.id,
		environmentId: build.environmentId,
		organizationId: build.organizationId,
	};
}

async function runningBuild(buildId: string) {
	const loaded = await loadBuild(buildId);
	if (!loaded || loaded.build.status !== "running") {
		throw new FatalError(NOT_RUNNING);
	}
	return loaded;
}

async function recordSession(
	buildId: string,
	sessionId: string | null,
): Promise<void> {
	if (!sessionId) return;
	await recordBuildSession(buildId, sessionId).catch((error: unknown) =>
		console.error(
			`[environment-build] could not record session ${sessionId} for build ${buildId}`,
			error,
		),
	);
}

function recordingSessionOnDelete(buildId: string) {
	return {
		madeByCaller: true,
		beforeDelete: (sessionId: string) => recordBuildSession(buildId, sessionId),
	};
}

async function runningBoxName(buildId: string): Promise<string> {
	return buildBoxNameFor((await runningBuild(buildId)).build);
}

/**
 * The golden the build starts from, which is also what its swap is guarded
 * on, and the template decided once for the build; null for a build that
 * already finished. A drive environment's build may activate only with a template.
 */
export async function beginBuild(buildId: string): Promise<{
	sourceRef: string;
	templateDrive: string | null;
	templateFrom: string | null;
	templateRequired: boolean;
} | null> {
	"use step";
	const loaded = await loadBuild(buildId);
	if (!loaded || loaded.build.status !== "running") return null;
	const { build, environment } = loaded;
	const drives = environment.version >= DRIVE_VERSION;
	const templateFrom =
		drives && build.kind === "incremental"
			? await newWorkspaceTemplate(environment.id)
			: null;
	const templateDrive =
		drives && (build.kind === "fresh" || templateFrom)
			? sandboxTemplateDrive(environment.id, buildId, environment.region)
			: null;
	logControl("build.started", scopeOf(build), {
		"build.kind": build.kind,
		"build.trigger": build.trigger,
		"build.template": templateDrive !== null,
	});
	if (drives && !templateDrive) {
		logControl("build.template_skipped", scopeOf(build), {}, "warn");
	}
	return {
		sourceRef: environment.sourceRef,
		templateDrive,
		templateFrom,
		templateRequired: drives,
	};
}

/**
 * Creates the box once: a retry finds the box by its name. An incremental
 * build forks the golden; a fresh one starts from the image. With
 * `checkRootDisk`, a fork whose disk holds agent CLIs reports it.
 */
export async function createBox(
	buildId: string,
	sourceRef: string,
	checkRootDisk: boolean,
): Promise<"ready" | "root-disk-agents"> {
	"use step";
	const { build, environment } = await runningBuild(buildId);
	const inputs = await prepareBuild(build);
	const name = buildBoxNameFor(build);
	await recordBuildSandbox(build.id, name);
	const source: BuildBoxSource =
		build.kind === "incremental" &&
		environment.sourceKind === "fork" &&
		!SANDBOX_TEMPLATE_DRIVE_PATTERN.test(sourceRef)
			? { kind: "fork", golden: sourceRef }
			: { kind: "image", region: environment.region };
	const sessionId = await within(
		createBuildBox({
			name,
			source,
			networkPolicy: inputs.networkPolicy,
			organizationId: build.organizationId,
			environmentId: build.environmentId,
			buildId: build.id,
			sessionTimeoutMs: BUILD_LIMIT_MS,
		}),
		BOX_READY_MS,
		`The box was not ready within ${BOX_READY_MS / 1000} seconds`,
	);
	await recordSession(build.id, sessionId);
	if (!checkRootDisk || source.kind !== "fork") return "ready";
	return (await buildBoxRootDiskAgents(name)) ? "root-disk-agents" : "ready";
}

export async function createTemplateBox(
	buildId: string,
	templateDrive: string,
	templateFrom: string | null,
): Promise<string> {
	"use step";
	const { build, environment } = await runningBuild(buildId);
	const inputs = await prepareBuild(build);
	const templateMaxSize = templateFrom
		? undefined
		: await organizationWorkspaceDriveBytes(build.organizationId);
	const sessionId = await within(
		createBuildBox({
			name: templateBoxName(build.id),
			source: { kind: "image", region: environment.region },
			networkPolicy: inputs.networkPolicy,
			organizationId: build.organizationId,
			environmentId: build.environmentId,
			buildId: build.id,
			sessionTimeoutMs: BUILD_LIMIT_MS,
			templateDrive,
			templateFrom,
			templateMaxSize,
		}),
		BOX_READY_MS,
		`The box was not ready within ${BOX_READY_MS / 1000} seconds`,
	);
	await recordSession(build.id, sessionId);
	return templateBoxName(build.id);
}

/** Deletes the fork of a build that will start again. */
export async function deleteFork(buildId: string): Promise<void> {
	"use step";
	await deleteSandbox(buildBoxName(buildId), recordingSessionOnDelete(buildId));
}

export async function makeFresh(buildId: string): Promise<void> {
	"use step";
	if (!(await markBuildFresh(buildId))) throw new FatalError(NOT_RUNNING);
}

export async function startCommand(
	buildId: string,
	key: BuildCommandKey,
	timeoutSeconds: number,
	box?: string,
): Promise<number> {
	"use step";
	const { build } = await runningBuild(buildId);
	const inputs = await prepareBuild(build);
	const install = inputs.install;
	if (key === "install" && !install) {
		throw new BuildFailure(`No [install] in ${inputs.installSource}`);
	}
	const primaryDir = sandboxCheckoutDir(
		SANDBOX_PATHS.workspace,
		inputs.checkouts[0]?.path ?? ".",
	);
	await startBuildCommand({
		name: box ?? buildBoxNameFor(build),
		key,
		script:
			key === "checkout" || !install
				? checkoutScript({
						root: SANDBOX_PATHS.workspace,
						checkouts: inputs.checkouts,
					})
				: ["set -euo pipefail", ...install.commands].join("\n"),
		env: inputs.env,
		...(key === "install"
			? { cwd: install?.cwd ? `${primaryDir}/${install.cwd}` : primaryDir }
			: {}),
		timeoutSeconds,
		inOverlay: box !== undefined,
	});
	return Date.now();
}

/**
 * Reads the command; a finished checkout records the primary's commit. The
 * workflow reads a finished command once, so it is logged once.
 */
export async function readCommand(
	buildId: string,
	key: BuildCommandKey,
	startedAt: number,
	box?: string,
): Promise<BuildCommandState> {
	"use step";
	const [name, running] = box
		? [box, null]
		: await runningBuild(buildId).then(
				({ build }) => [buildBoxNameFor(build), build] as const,
			);
	const state = await readBuildCommand({ name, key });
	if (state.exitCode === null) return state;
	if (!box && key === "checkout" && state.exitCode === 0) {
		const commitSha = state.tail.split("\n").at(-1) ?? "";
		if (/^[0-9a-f]{40}$/.test(commitSha)) {
			await recordBuildCommit(buildId, commitSha);
		}
	}
	const build = running ?? (await loadBuild(buildId))?.build;
	if (build) {
		logControl(
			"build.command_finished",
			scopeOf(build),
			{
				"build.command": key,
				"build.box": box ? "template" : "build",
				"build.exit_code": state.exitCode,
				ms: Date.now() - startedAt,
			},
			state.exitCode === 0 ? "info" : "warn",
		);
	}
	return state;
}

export async function enterLayout(box: string): Promise<void> {
	"use step";
	await runAsRoot(box, TEMPLATE_LAYOUT_SCRIPT);
}

export async function sealBuildTemplate(box: string): Promise<void> {
	"use step";
	await runAsRoot(box, SEAL_TEMPLATE_SCRIPT);
}

/** A fork of a drive a box still holds is torn. */
export async function templateDetached(
	templateDrive: string,
): Promise<boolean> {
	"use step";
	return waitForDriveDetached(templateDrive);
}

export async function boxStopped(box: string): Promise<boolean> {
	"use step";
	return buildBoxStopped(box);
}

export async function boxSnapshotId(buildId: string): Promise<string | null> {
	"use step";
	return buildBoxSnapshotId(await runningBoxName(buildId));
}

export async function stopBox(buildId: string, box?: string): Promise<void> {
	"use step";
	await stopBuildBox(box ?? (await runningBoxName(buildId)));
}

export async function snapshotTaken(
	buildId: string,
	previous: string | null,
): Promise<boolean> {
	"use step";
	const { build } = await runningBuild(buildId);
	const taken = await buildBoxSnapshotTaken(buildBoxNameFor(build), previous);
	if (taken) logControl("build.snapshot_taken", scopeOf(build));
	return taken;
}

/**
 * Makes the box the environment's golden. A retry after the swap committed
 * finds the build succeeded and does not swap again.
 */
export async function activateBuild(
	buildId: string,
	previousSourceRef: string,
	templateDrive: string | null,
): Promise<boolean> {
	"use step";
	const loaded = await loadBuild(buildId);
	if (!loaded) throw new FatalError(NOT_RUNNING);
	const name = buildBoxNameFor(loaded.build);
	if (loaded.build.status === "succeeded" && loaded.build.goldenRef === name) {
		return true;
	}
	if (loaded.build.status !== "running") throw new FatalError(NOT_RUNNING);
	const succeeded = await succeedBuild({
		build: loaded.build,
		previousSourceRef,
		goldenRef: name,
		templateDrive,
	});
	if (succeeded) {
		logControl("build.succeeded", scopeOf(loaded.build), {
			"build.template_kept": templateDrive !== null,
			ms: Date.now() - loaded.build.startedAt.getTime(),
		});
	}
	return succeeded;
}

/**
 * After the swap: deletes the goldens past `KEPT_GOLDENS`. A delete that fails
 * is logged and tried again by the next build. Only a production deployment
 * deletes: a preview shares production's sandboxes.
 */
export async function pruneOldGoldens(buildId: string): Promise<void> {
	"use step";
	const loaded = await loadBuild(buildId);
	if (loaded) await pruneGoldens(loaded.environment);
}

/** Logs the drop only with a reason; a failed build already logs why. */
export async function dropTemplate(
	buildId: string,
	templateDrive: string,
	reason?: string,
): Promise<void> {
	"use step";
	const loaded = await loadBuild(buildId);
	if (loaded?.build.status === "succeeded") return;
	if (loaded && reason) {
		logControl(
			"build.template_dropped",
			scopeOf(loaded.build),
			{ "build.reason": reason },
			"warn",
		);
	}
	await deleteSandbox(
		templateBoxName(buildId),
		recordingSessionOnDelete(buildId),
	);
	if (!(await waitForDriveDetached(templateDrive))) {
		console.error(
			`[environment-build] ${buildId}: ${templateDrive} is still attached; the cleanup job deletes it`,
		);
		return;
	}
	await deleteDrive(templateDrive, { madeByCaller: true });
}

/**
 * Never deletes the box of a build that succeeded: that box is the golden.
 * Runs only in a workflow this deployment started, so the boxes are its own.
 */
export async function failBuildAndCleanUp(
	buildId: string,
	reason: string,
	loggedReason: string,
): Promise<void> {
	"use step";
	const failed = await failBuild(buildId, reason);
	const loaded = await loadBuild(buildId);
	if (failed && loaded) {
		logControl(
			"build.failed",
			scopeOf(loaded.build),
			{
				"build.reason": loggedReason,
				ms: Date.now() - loaded.build.startedAt.getTime(),
			},
			"error",
		);
	}
	if (loaded?.build.status === "succeeded") return;
	await deleteSandbox(buildBoxName(buildId), recordingSessionOnDelete(buildId));
	await deleteSandbox(
		freshBuildBoxName(buildId),
		recordingSessionOnDelete(buildId),
	);
}
