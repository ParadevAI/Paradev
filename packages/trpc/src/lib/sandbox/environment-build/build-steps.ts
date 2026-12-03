import { BUILD_ERRORS } from "@superset/shared/sandbox/build-errors";
import {
	SANDBOX_PATHS,
	sandboxCheckoutDir,
	sandboxTemplateDrive,
} from "@superset/shared/sandbox/contract";
import { FatalError } from "workflow";
import { OVERLAY_ROOT_REGION, overlayRootEnabled } from "../overlay-root";
import {
	type BuildBoxSource,
	type BuildCommandState,
	buildBoxRootDiskAgents,
	buildBoxSnapshotId,
	buildBoxSnapshotTaken,
	createBuildBox,
	DriveStillAttachedError,
	deleteDrive,
	deleteSandbox,
	enterTemplateLayout,
	readBuildCommand,
	sealTemplate,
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
	claimBuildTemplate,
	failBuild,
	loadBuild,
	markBuildFresh,
	markTemplateDeleted,
	recordBuildCommit,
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

async function runningBoxName(
	buildId: string,
	template = false,
): Promise<string> {
	const { build } = await runningBuild(buildId);
	return template ? templateBoxName(build.id) : buildBoxNameFor(build);
}

/**
 * The golden the build starts from, which is also what its swap is guarded
 * on; null for a build that already finished. Under the overlay flag the
 * build also writes a template drive, decided here once.
 */
export async function beginBuild(buildId: string): Promise<string | null> {
	"use step";
	const loaded = await loadBuild(buildId);
	if (!loaded || loaded.build.status !== "running") return null;
	const { build, environment } = loaded;
	if (
		environment.region === OVERLAY_ROOT_REGION &&
		(await overlayRootEnabled(build.organizationId))
	) {
		await claimBuildTemplate(
			buildId,
			sandboxTemplateDrive(environment.id, buildId, environment.region),
		);
	}
	return environment.sourceRef;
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
	const source: BuildBoxSource =
		build.kind === "incremental" && environment.sourceKind === "fork"
			? { kind: "fork", golden: sourceRef }
			: { kind: "image", region: environment.region };
	await within(
		createBuildBox({
			name,
			source,
			networkPolicy: inputs.networkPolicy,
			organizationId: build.organizationId,
			sessionTimeoutMs: BUILD_LIMIT_MS,
		}),
		BOX_READY_MS,
		`The box was not ready within ${BOX_READY_MS / 1000} seconds`,
	);
	if (!checkRootDisk || source.kind !== "fork") return "ready";
	return (await buildBoxRootDiskAgents(name)) ? "root-disk-agents" : "ready";
}

/** False when the build writes no template. */
export async function createTemplateBox(buildId: string): Promise<boolean> {
	"use step";
	const { build, environment } = await runningBuild(buildId);
	if (!build.templateDrive) return false;
	const inputs = await prepareBuild(build);
	await within(
		createBuildBox({
			name: templateBoxName(build.id),
			source: { kind: "image", region: environment.region },
			networkPolicy: inputs.networkPolicy,
			organizationId: build.organizationId,
			sessionTimeoutMs: BUILD_LIMIT_MS,
			templateDrive: build.templateDrive,
		}),
		BOX_READY_MS,
		`The box was not ready within ${BOX_READY_MS / 1000} seconds`,
	);
	return true;
}

/** Deletes the fork of a build that will start again. */
export async function deleteFork(buildId: string): Promise<void> {
	"use step";
	await deleteSandbox(buildBoxName(buildId), { madeByCaller: true });
}

export async function makeFresh(buildId: string): Promise<void> {
	"use step";
	if (!(await markBuildFresh(buildId))) throw new FatalError(NOT_RUNNING);
}

export async function startCommand(
	buildId: string,
	key: BuildCommandKey,
	timeoutSeconds: number,
	template = false,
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
		name: template ? templateBoxName(build.id) : buildBoxNameFor(build),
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
		inOverlay: template,
	});
}

/** Reads the command; a finished checkout records the primary's commit. */
export async function readCommand(
	buildId: string,
	key: BuildCommandKey,
	template = false,
): Promise<BuildCommandState> {
	"use step";
	const state = await readBuildCommand({
		name: await runningBoxName(buildId, template),
		key,
	});
	if (!template && key === "checkout" && state.exitCode === 0) {
		const commitSha = state.tail.split("\n").at(-1) ?? "";
		if (/^[0-9a-f]{40}$/.test(commitSha)) {
			await recordBuildCommit(buildId, commitSha);
		}
	}
	return state;
}

export async function enterLayout(buildId: string): Promise<void> {
	"use step";
	await enterTemplateLayout(await runningBoxName(buildId, true));
}

export async function sealBuildTemplate(buildId: string): Promise<void> {
	"use step";
	await sealTemplate(await runningBoxName(buildId, true));
}

/** A fork of a drive a box still holds is torn. */
export async function templateDetached(buildId: string): Promise<boolean> {
	"use step";
	const { build, environment } = await runningBuild(buildId);
	try {
		await waitForDriveDetached(
			sandboxTemplateDrive(environment.id, build.id, environment.region),
		);
		return true;
	} catch (error) {
		if (error instanceof DriveStillAttachedError) return false;
		throw error;
	}
}

export async function boxSnapshotId(buildId: string): Promise<string | null> {
	"use step";
	return buildBoxSnapshotId(await runningBoxName(buildId));
}

export async function stopBox(
	buildId: string,
	template = false,
): Promise<void> {
	"use step";
	await stopBuildBox(await runningBoxName(buildId, template));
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

/** A failed template leaves the golden to finish; new workspaces then start as today. */
export async function dropTemplate(
	buildId: string,
	reason: string,
): Promise<void> {
	"use step";
	console.error(`[environment-build] ${buildId}: template dropped: ${reason}`);
	await deleteTemplate(buildId);
}

async function deleteTemplate(buildId: string): Promise<void> {
	const templateDrive = (await loadBuild(buildId))?.build.templateDrive;
	if (templateDrive) await markTemplateDeleted(buildId);
	await deleteSandbox(templateBoxName(buildId), { madeByCaller: true });
	if (!templateDrive) return;
	try {
		await waitForDriveDetached(templateDrive);
	} catch (error) {
		if (!(error instanceof DriveStillAttachedError)) throw error;
		console.error(
			`[environment-build] ${buildId}: ${error.message}; the cleanup job deletes it`,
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
	await deleteSandbox(buildBoxName(buildId), { madeByCaller: true });
	await deleteSandbox(freshBuildBoxName(buildId), { madeByCaller: true });
	await deleteTemplate(buildId);
}
