import * as Sentry from "@sentry/core";
import { DRIVE_VERSION, FIRST_VERSION } from "@superset/db/schema";
import { sandboxAgentToolsDrive } from "@superset/shared/sandbox/contract";
import { currentBundleSha } from "../../router/environment/current-bundle";
import { findDrive } from "./vercel";

const DRIVE_LOOKUP_TIMEOUT_MS = 3_000;

/**
 * A region has drives once the release published its agents drive for today's
 * bundle; template and workspace drives are made in the environment's region.
 */
export async function regionHasDrives(
	region: string,
	timeoutMs = DRIVE_LOOKUP_TIMEOUT_MS,
): Promise<boolean> {
	const signal = AbortSignal.timeout(timeoutMs);
	const timedOut = new Promise<never>((_, reject) =>
		signal.addEventListener("abort", () => reject(signal.reason), {
			once: true,
		}),
	);
	try {
		const drive = await Promise.race([
			currentBundleSha().then((sha) =>
				findDrive(sandboxAgentToolsDrive(region, sha), signal),
			),
			timedOut,
		]);
		return drive !== null;
	} catch (error) {
		Sentry.captureException(error, { tags: { region } });
		return false;
	}
}

/** The version a new environment records: drives wherever the region has them. */
export async function newEnvironmentVersion(
	region: string,
	timeoutMs?: number,
): Promise<number> {
	return (await regionHasDrives(region, timeoutMs))
		? DRIVE_VERSION
		: FIRST_VERSION;
}
