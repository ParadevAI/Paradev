import { BUILD_ERRORS } from "@superset/shared/sandbox/build-errors";
import {
	SANDBOX_PATHS,
	sandboxCheckoutDir,
	sandboxTemplateDrive,
} from "@superset/shared/sandbox/contract";
import { FatalError } from "workflow";
import { overlayRootEnabled } from "../overlay-root";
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
	within,
} from "./environment-build";
import { BUILD_LIMIT_MS } from "./limits";
import { checkoutScript } from "./policy";
import { pruneGoldens, pruneTemplates } from "./prune";
import {
	claimBuildTemplate,
	failBuild,
	loadBuild,
	markBuildFresh,
	markTemplateDeleted,
	recordBuildCommit,
	succeedBuild,
	succeedTemplateBuild,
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

async function runningBoxName(buildId: string): Promise<string> {
	return buildBoxNameFor((await runningBuild(buildId)).build);
}

/**
 * The golden the build starts from, which is also what its swap is guarded
 * on; null for a build that already finished.
 */
export async function beginBuild(buildId: string): Promise<string | null> {
	"use step";
	const loaded = await loadBuild(buildId);
	if (!loaded || loaded.build.status !== "running") return null;
	return loaded.environment.sourceRef;
}

/**
 * Creates the box once: a retry finds the box by its name. An incremental
 * build forks the golden; a fresh one starts from the image. With
 * `checkRootDisk`, a fork whose disk holds agent CLIs reports it. Under the
 * overlay flag the build writes a template drive instead, from the image.
 */
export async function createBox(
	buildId: string,
	sourceRef: string,
	checkRootDisk: boolean,
): Promise<"ready" | "root-disk-agents" | "template"> {
	"use step";
	const { build, environment } = await runningBuild(buildId);
	const inputs = await prepareBuild(build);
	const name = buildBoxNameFor(build);
	const templateDrive =
		build.templateDrive ??
		((await overlayRootEnabled(build.organizationId))
			? await claimBuildTemplate(
					build.id,
					sandboxTemplateDrive(environment.id, build.id, environment.region),
				)
			: null);
	const source: BuildBoxSource =
		build.kind === "incremental" &&
		environment.sourceKind === "fork" &&
		!templateDrive
			? { kind: "fork", golden: sourceRef }
			: { kind: "image", region: environment.region };
	await within(
		createBuildBox({
			name,
			source,
			networkPolicy: inputs.networkPolicy,
			organizationId: build.organizationId,
			sessionTimeoutMs: BUILD_LIMIT_MS,
			...(templateDrive ? { templateDrive } : {}),
		}),
		BOX_READY_MS,
		`The box was not ready within ${BOX_READY_MS / 1000} seconds`,
	);
	if (templateDrive) return "template";
	if (!checkRootDisk || source.kind !== "fork") return "ready";
	return (await buildBoxRootDiskAgents(name)) ? "root-disk-agents" : "ready";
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
		name: buildBoxNameFor(build),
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
		inOverlay: Boolean(build.templateDrive),
	});
}

/** Reads the command; a finished checkout records the primary's commit. */
export async function readCommand(
	buildId: string,
	key: BuildCommandKey,
): Promise<BuildCommandState> {
	"use step";
	const state = await readBuildCommand({
		name: await runningBoxName(buildId),
		key,
	});
	if (key === "checkout" && state.exitCode === 0) {
		const commitSha = state.tail.split("\n").at(-1) ?? "";
		if (/^[0-9a-f]{40}$/.test(commitSha)) {
			await recordBuildCommit(buildId, commitSha);
		}
	}
	return state;
}

export async function enterLayout(buildId: string): Promise<void> {
	"use step";
	await enterTemplateLayout(await runningBoxName(buildId));
}

/** Strips the template; a sign-in or key a workspace would inherit fails the build. */
export async function sealBuildTemplate(buildId: string): Promise<void> {
	"use step";
	const found = await sealTemplate(await runningBoxName(buildId));
	if (found) {
		throw new BuildFailure(
			`The build left sign-ins or keys every workspace would get:\n${found}`,
		);
	}
}

/** A fork of a drive a box still holds is torn. */
export async function templateDetached(buildId: string): Promise<boolean> {
	"use step";
	const { build } = await runningBuild(buildId);
	if (!build.templateDrive) throw new FatalError(NOT_RUNNING);
	try {
		await waitForDriveDetached(build.templateDrive);
		return true;
	} catch (error) {
		if (error instanceof DriveStillAttachedError) return false;
		throw error;
	}
}

/** Makes the template current; a retry after it committed finds the build succeeded. */
export async function publishTemplate(buildId: string): Promise<void> {
	"use step";
	const loaded = await loadBuild(buildId);
	if (
		!(await succeedTemplateBuild(buildId)) &&
		loaded?.build.status !== "succeeded"
	) {
		throw new FatalError(NOT_RUNNING);
	}
	if (!loaded) return;
	await deleteSandbox(buildBoxNameFor(loaded.build), {
		madeByCaller: true,
	}).catch((error) => {
		console.error(
			`[environment-build] ${buildId}: builder not deleted; its session ends on its own`,
			error,
		);
	});
}

export async function boxSnapshotId(buildId: string): Promise<string | null> {
	"use step";
	return buildBoxSnapshotId(await runningBoxName(buildId));
}

export async function stopBox(buildId: string): Promise<void> {
	"use step";
	await stopBuildBox(await runningBoxName(buildId));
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
	if (loaded?.build.templateDrive) await pruneTemplates(loaded.environment.id);
	else if (loaded) await pruneGoldens(loaded.environment);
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
	const templateDrive = loaded?.build.templateDrive;
	if (templateDrive && !loaded.build.templateDeletedAt) {
		await waitForDriveDetached(templateDrive);
		await deleteDrive(templateDrive, { madeByCaller: true });
		await markTemplateDeleted(buildId);
	}
}
