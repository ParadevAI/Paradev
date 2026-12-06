import { BUILD_ERRORS } from "@superset/shared/sandbox/build-errors";
import {
	SANDBOX_PATHS,
	SANDBOX_TEMPLATE_DRIVE_PATTERN,
	sandboxCheckoutDir,
	sandboxTemplateDrive,
} from "@superset/shared/sandbox/contract";
import { FatalError } from "workflow";
import { OVERLAY_ROOT_REGION, overlayRootEnabled } from "../overlay-root";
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
	currentTemplate,
	failBuild,
	loadBuild,
	markBuildFresh,
	recordBuildCommit,
	recordBuildSandbox,
	recordBuildSession,
	succeedBuild,
} from "./store";

export type BuildCommandKey = "checkout" | "install";

const NOT_RUNNING = BUILD_ERRORS.notRunning;

async function runningBuild(buildId: string) {
	const loaded = await loadBuild(buildId);
	if (!loaded || loaded.build.status !== "running") {
		throw new FatalError(NOT_RUNNING);
	}
	return loaded;
}

/** Logged, never thrown: a lost record must not fail the build. */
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

/** A box this build made, whose session is recorded before it goes. */
function ownBox(buildId: string) {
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
 * on; null for a build that already finished. Under the overlay flag the
 * build also writes a template drive, decided here once.
 */
export async function beginBuild(
	buildId: string,
): Promise<{ sourceRef: string; templateDrive: string | null } | null> {
	"use step";
	const loaded = await loadBuild(buildId);
	if (!loaded || loaded.build.status !== "running") return null;
	const { build, environment } = loaded;
	const templateDrive =
		environment.region === OVERLAY_ROOT_REGION &&
		(await overlayRootEnabled(build.organizationId))
			? sandboxTemplateDrive(environment.id, buildId, environment.region)
			: null;
	return { sourceRef: environment.sourceRef, templateDrive };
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
	await within(
		createBuildBox({
			name,
			source,
			networkPolicy: inputs.networkPolicy,
			organizationId: build.organizationId,
			environmentId: build.environmentId,
			buildId: build.id,
			sessionTimeoutMs: BUILD_LIMIT_MS,
		}).then((sessionId) => recordSession(build.id, sessionId)),
		BOX_READY_MS,
		`The box was not ready within ${BOX_READY_MS / 1000} seconds`,
	);
	if (!checkRootDisk || source.kind !== "fork") return "ready";
	return (await buildBoxRootDiskAgents(name)) ? "root-disk-agents" : "ready";
}

export async function createTemplateBox(
	buildId: string,
	templateDrive: string,
): Promise<string> {
	"use step";
	const { build, environment } = await runningBuild(buildId);
	const inputs = await prepareBuild(build);
	await within(
		createBuildBox({
			name: templateBoxName(build.id),
			source: { kind: "image", region: environment.region },
			networkPolicy: inputs.networkPolicy,
			organizationId: build.organizationId,
			environmentId: build.environmentId,
			buildId: build.id,
			sessionTimeoutMs: BUILD_LIMIT_MS,
			templateDrive,
			templateFrom:
				build.kind === "incremental"
					? await currentTemplate(environment.id)
					: null,
		}).then((sessionId) => recordSession(build.id, sessionId)),
		BOX_READY_MS,
		`The box was not ready within ${BOX_READY_MS / 1000} seconds`,
	);
	return templateBoxName(build.id);
}

/** Deletes the fork of a build that will start again. */
export async function deleteFork(buildId: string): Promise<void> {
	"use step";
	await deleteSandbox(buildBoxName(buildId), ownBox(buildId));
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
): Promise<void> {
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
}

/** Reads the command; a finished checkout records the primary's commit. */
export async function readCommand(
	buildId: string,
	key: BuildCommandKey,
	box?: string,
): Promise<BuildCommandState> {
	"use step";
	const state = await readBuildCommand({
		name: box ?? (await runningBoxName(buildId)),
		key,
	});
	if (!box && key === "checkout" && state.exitCode === 0) {
		const commitSha = state.tail.split("\n").at(-1) ?? "";
		if (/^[0-9a-f]{40}$/.test(commitSha)) {
			await recordBuildCommit(buildId, commitSha);
		}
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
	return buildBoxSnapshotTaken(await runningBoxName(buildId), previous);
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
	return succeedBuild({
		build: loaded.build,
		previousSourceRef,
		goldenRef: name,
		templateDrive,
	});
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

export async function dropTemplate(
	buildId: string,
	templateDrive: string,
): Promise<void> {
	"use step";
	if ((await loadBuild(buildId))?.build.status === "succeeded") return;
	await deleteSandbox(templateBoxName(buildId), ownBox(buildId));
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
): Promise<void> {
	"use step";
	await failBuild(buildId, reason);
	const loaded = await loadBuild(buildId);
	if (loaded?.build.status === "succeeded") return;
	await deleteSandbox(buildBoxName(buildId), ownBox(buildId));
	await deleteSandbox(freshBuildBoxName(buildId), ownBox(buildId));
}
