import * as Sentry from "@sentry/core";
import { DRIVE_VERSION, FIRST_VERSION } from "@superset/db/schema";
import { sandboxAgentToolsDrive } from "@superset/shared/sandbox/contract";
import { currentBundleSha } from "../../router/environment/current-bundle";
import { findDrive } from "./vercel";

/**
 * A region has drives once the release published its agents drive for today's
 * bundle; template and workspace drives are made in the environment's region.
 */
export async function regionHasDrives(region: string): Promise<boolean> {
	try {
		return (
			(await findDrive(
				sandboxAgentToolsDrive(region, await currentBundleSha()),
			)) !== null
		);
	} catch (error) {
		Sentry.captureException(error, { tags: { region } });
		return false;
	}
}

/** The version a new environment records: drives wherever the region has them. */
export async function newEnvironmentVersion(region: string): Promise<number> {
	return (await regionHasDrives(region)) ? DRIVE_VERSION : FIRST_VERSION;
}
