import { BUILD_ERRORS } from "@superset/shared/sandbox/build-errors";
import { FatalError, sleep } from "workflow";
import { TIMED_OUT_EXIT_CODE } from "../build-command";
import {
	activateBuild,
	type BuildCommandKey,
	beginBuild,
	boxSnapshotId,
	createBox,
	createTemplateBox,
	deleteFork,
	dropTemplate,
	enterLayout,
	failBuildAndCleanUp,
	makeFresh,
	pruneOldGoldens,
	readCommand,
	sealBuildTemplate,
	snapshotTaken,
	startCommand,
	stopBox,
	templateDetached,
} from "./build-steps";
import { BUILD_LIMIT_MESSAGE, BUILD_LIMIT_MS, BUILD_POLL_MS } from "./limits";

export type BuildOutcome = "succeeded" | "failed" | "skipped";

/**
 * Builds an environment's golden from `[install]` and makes it the one new
 * workspaces start from. The box does the long work; each step only starts
 * or checks it. A failure leaves the current golden in place; a success
 * deletes the goldens past `KEPT_GOLDENS`, last. A fork whose
 * disk holds agent CLIs is rebuilt from the image. Under the overlay flag a
 * template drive is built beside the golden; if it fails, only the template
 * is dropped. The build is activated only after both end, so a template is
 * never current before it is sealed.
 */
export async function environmentBuildWorkflow(
	buildId: string,
): Promise<BuildOutcome> {
	"use workflow";
	const deadline = Date.now() + BUILD_LIMIT_MS;

	async function waitFor(done: () => Promise<boolean>): Promise<void> {
		while (!(await done())) {
			if (Date.now() >= deadline) throw new FatalError(BUILD_LIMIT_MESSAGE);
			await sleep(BUILD_POLL_MS);
		}
	}

	async function runOnBox(key: BuildCommandKey, template: boolean) {
		const secondsLeft = Math.floor((deadline - Date.now()) / 1000);
		if (secondsLeft <= 0) throw new FatalError(BUILD_LIMIT_MESSAGE);
		await startCommand(buildId, key, secondsLeft, template);
		let state = await readCommand(buildId, key, template);
		await waitFor(async () => {
			if (state.exitCode !== null) return true;
			state = await readCommand(buildId, key, template);
			return state.exitCode !== null;
		});
		if (state.exitCode === TIMED_OUT_EXIT_CODE) {
			throw new FatalError(BUILD_LIMIT_MESSAGE);
		}
		return { exitCode: state.exitCode ?? -1, tail: state.tail };
	}

	async function checkoutAndInstall(template = false) {
		const checkout = await runOnBox("checkout", template);
		if (checkout.exitCode !== 0) {
			throw new FatalError(
				`Could not fetch the repositories:\n${checkout.tail}`,
			);
		}
		const install = await runOnBox("install", template);
		if (install.exitCode !== 0) {
			throw new FatalError(
				`[install] exited with ${install.exitCode}:\n${install.tail}`,
			);
		}
	}

	async function buildTemplate(): Promise<void> {
		try {
			if (!(await createTemplateBox(buildId))) return;
			await enterLayout(buildId);
			await checkoutAndInstall(true);
			await sealBuildTemplate(buildId);
			await stopBox(buildId, true);
			await waitFor(() => templateDetached(buildId));
		} catch (error) {
			await dropTemplate(
				buildId,
				FatalError.is(error) ? error.message : String(error),
			).catch(() => {});
		}
	}

	let template: Promise<void> = Promise.resolve();
	try {
		const sourceRef = await beginBuild(buildId);
		if (sourceRef === null) return "skipped";
		template = buildTemplate();
		if ((await createBox(buildId, sourceRef, true)) === "root-disk-agents") {
			await makeFresh(buildId);
			await deleteFork(buildId);
			await createBox(buildId, sourceRef, false);
		}
		await checkoutAndInstall();
		const previousSnapshot = await boxSnapshotId(buildId);
		await stopBox(buildId);
		await waitFor(() => snapshotTaken(buildId, previousSnapshot));
		await template;
		if (!(await activateBuild(buildId, sourceRef))) {
			throw new FatalError(BUILD_ERRORS.environmentChanged);
		}
	} catch (error) {
		await template;
		await failBuildAndCleanUp(
			buildId,
			FatalError.is(error) ? error.message : BUILD_ERRORS.stoppedUnexpectedly,
		);
		return "failed";
	}
	try {
		await pruneOldGoldens(buildId);
	} catch (error) {
		console.error(
			`[environment-build] ${buildId}: old goldens not deleted; the next build tries again`,
			error,
		);
	}
	return "succeeded";
}
