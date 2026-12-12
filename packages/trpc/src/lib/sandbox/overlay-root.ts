import * as Sentry from "@sentry/core";
import { DRIVE_VERSION, FIRST_VERSION } from "@superset/db/schema";
import { sandboxAgentToolsDrive } from "@superset/shared/sandbox/contract";
import {
	currentBundleSha,
	recentBundleShas,
} from "../../router/environment/current-bundle";
import { findDrive } from "./vercel";

const DRIVE_LOOKUP_TIMEOUT_MS = 3_000;
const RECENT_BUNDLES = 10;

/** Null when `lookup` fails or outlasts `timeoutMs`; the failure is reported. */
async function lookUpWithin<T>(
	region: string,
	timeoutMs: number,
	lookup: (signal: AbortSignal) => Promise<T>,
): Promise<T | null> {
	const signal = AbortSignal.timeout(timeoutMs);
	const timedOut = new Promise<never>((_, reject) =>
		signal.addEventListener("abort", () => reject(signal.reason), {
			once: true,
		}),
	);
	try {
		return await Promise.race([lookup(signal), timedOut]);
	} catch (error) {
		Sentry.captureException(error, { tags: { region } });
		return null;
	}
}

/**
 * A region has drives once the release published its agents drive for today's
 * bundle; template and workspace drives are made in the environment's region.
 */
export async function regionHasDrives(
	region: string,
	timeoutMs = DRIVE_LOOKUP_TIMEOUT_MS,
): Promise<boolean> {
	const drive = await lookUpWithin(region, timeoutMs, async (signal) =>
		findDrive(sandboxAgentToolsDrive(region, await currentBundleSha()), signal),
	);
	return drive !== null;
}

/**
 * The version a new environment records: drives wherever the region has an
 * agents drive of a recent bundle. Today's can still be publishing there, and
 * an environment recorded at version 1 stays there.
 */
export async function newEnvironmentVersion(
	region: string,
	timeoutMs = DRIVE_LOOKUP_TIMEOUT_MS,
): Promise<number> {
	const newestWithDrive = await lookUpWithin(
		region,
		timeoutMs,
		async (signal) => {
			const shas = await recentBundleShas(RECENT_BUNDLES);
			const drives = await Promise.all(
				shas.map((sha) =>
					findDrive(sandboxAgentToolsDrive(region, sha), signal),
				),
			);
			const age = drives.findIndex((drive) => drive !== null);
			return age === -1 ? null : { age, sha: shas[age] ?? "" };
		},
	);
	if (newestWithDrive?.age === 0) return DRIVE_VERSION;
	console.warn(
		newestWithDrive
			? `[environment] ${region} has no agents drive for today's bundle; ${newestWithDrive.sha.slice(0, 12)} has one, so the environment records version ${DRIVE_VERSION}`
			: `[environment] found no agents drive in ${region} for the last ${RECENT_BUNDLES} bundles; the environment records version ${FIRST_VERSION}`,
	);
	return newestWithDrive ? DRIVE_VERSION : FIRST_VERSION;
}
