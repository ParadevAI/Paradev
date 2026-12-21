import { BUILD_ERRORS } from "@superset/shared/sandbox/build-errors";
import { FatalError, sleep } from "workflow";
import { TIMED_OUT_EXIT_CODE } from "../build-command";
import {
	activateBuild,
	type BuildCommandKey,
	beginBuild,
	boxSnapshotId,
	boxStopped,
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

const CHECKOUT_FAILED = "Could not fetch the repositories";
const INSTALL_FAILED = "[install] failed";

/** Only `logReason` reaches the control log: a step's message can hold command output. */
class BuildStop extends FatalError {
	constructor(
		readonly logReason: string,
		message: string = logReason,
	) {
		super(message);
	}
}

function logReason(error: unknown): string {
	return error instanceof BuildStop
		? error.logReason
		: BUILD_ERRORS.stoppedUnexpectedly;
}

function templateFailure(error: unknown): string {
	return error instanceof BuildStop && error.message !== error.logReason
		? `${BUILD_ERRORS.templateFailed}:\n${error.message}`
		: BUILD_ERRORS.templateFailed;
}

/**
 * Builds an environment's golden from `[install]` and makes it the one new
 * workspaces start from. The box does the long work; each step only starts
 * or checks it. A failure leaves the current golden in place; a success
 * deletes the goldens past `KEPT_GOLDENS`, last. A fork whose
 * disk holds agent CLIs is rebuilt from the image.
 */
export async function environmentBuildWorkflow(
	buildId: string,
): Promise<BuildOutcome> {
	"use workflow";
	const deadline = Date.now() + BUILD_LIMIT_MS;

	async function waitFor(done: () => Promise<boolean>): Promise<void> {
		while (!(await done())) {
			if (Date.now() >= deadline) throw new BuildStop(BUILD_LIMIT_MESSAGE);
			await sleep(BUILD_POLL_MS);
		}
	}

	async function runOnBox(key: BuildCommandKey, box?: string) {
		const secondsLeft = Math.floor((deadline - Date.now()) / 1000);
		if (secondsLeft <= 0) throw new BuildStop(BUILD_LIMIT_MESSAGE);
		const startedAt = await startCommand(buildId, key, secondsLeft, box);
		let state = await readCommand(buildId, key, startedAt, box);
		await waitFor(async () => {
			if (state.exitCode !== null) return true;
			state = await readCommand(buildId, key, startedAt, box);
			return state.exitCode !== null;
		});
		if (state.exitCode === TIMED_OUT_EXIT_CODE) {
			throw new BuildStop(BUILD_LIMIT_MESSAGE);
		}
		return { exitCode: state.exitCode ?? -1, tail: state.tail };
	}

	async function checkoutAndInstall(box?: string) {
		const checkout = await runOnBox("checkout", box);
		if (checkout.exitCode !== 0) {
			throw new BuildStop(
				CHECKOUT_FAILED,
				`${CHECKOUT_FAILED}:\n${checkout.tail}`,
			);
		}
		const install = await runOnBox("install", box);
		if (install.exitCode !== 0) {
			throw new BuildStop(
				INSTALL_FAILED,
				`[install] exited with ${install.exitCode}:\n${install.tail}`,
			);
		}
	}

	async function buildTemplate(
		templateDrive: string,
		templateFrom: string | null,
	): Promise<true | string> {
		try {
			const box = await createTemplateBox(buildId, templateDrive, templateFrom);
			await enterLayout(box);
			await checkoutAndInstall(box);
			await sealBuildTemplate(box);
			await stopBox(buildId, box);
			await waitFor(() => boxStopped(box));
			if (await templateDetached(templateDrive)) return true;
			throw new Error(`${templateDrive} is still attached`);
		} catch (error) {
			await dropTemplate(buildId, templateDrive, logReason(error)).catch(
				() => {},
			);
			return templateFailure(error);
		}
	}

	let template: Promise<true | string | null> | null = null;
	let templateDrive: string | null = null;
	try {
		const begun = await beginBuild(buildId);
		if (begun === null) return "skipped";
		const { sourceRef } = begun;
		templateDrive = begun.templateDrive;
		if (begun.templateRequired && !templateDrive) {
			throw new BuildStop(BUILD_ERRORS.noTemplateToBuildOn);
		}
		if (templateDrive) {
			template = Promise.race([
				buildTemplate(templateDrive, begun.templateFrom),
				sleep(Math.max(1, deadline - Date.now())).then(() => null),
			]);
		}
		if ((await createBox(buildId, sourceRef, true)) === "root-disk-agents") {
			await makeFresh(buildId);
			await deleteFork(buildId);
			await createBox(buildId, sourceRef, false);
		}
		await checkoutAndInstall();
		const previousSnapshot = await boxSnapshotId(buildId);
		await stopBox(buildId);
		await waitFor(() => snapshotTaken(buildId, previousSnapshot));
		const sealed = await template;
		if (sealed === null && templateDrive) {
			await dropTemplate(buildId, templateDrive, BUILD_LIMIT_MESSAGE).catch(
				() => {},
			);
		}
		if (templateDrive && sealed !== true) {
			throw sealed === null
				? new BuildStop(BUILD_LIMIT_MESSAGE)
				: new BuildStop(BUILD_ERRORS.templateFailed, sealed);
		}
		if (!(await activateBuild(buildId, sourceRef, templateDrive))) {
			throw new BuildStop(BUILD_ERRORS.environmentChanged);
		}
	} catch (error) {
		await template;
		await failBuildAndCleanUp(
			buildId,
			FatalError.is(error) ? error.message : BUILD_ERRORS.stoppedUnexpectedly,
			logReason(error),
		);
		if (templateDrive) {
			await dropTemplate(buildId, templateDrive).catch(() => {});
		}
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
