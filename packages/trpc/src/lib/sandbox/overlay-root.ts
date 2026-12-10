import * as Sentry from "@sentry/core";
import { DRIVE_VERSION, FIRST_VERSION } from "@superset/db/schema";
import { FEATURE_FLAGS } from "@superset/shared/constants";
import { sandboxAgentToolsDrive } from "@superset/shared/sandbox/contract";
import { currentBundleSha } from "../../router/environment/current-bundle";
import { posthog } from "../analytics";
import { organizationFlagEnabled } from "../feature-flags";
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

/** The version a new environment records. The only read of the flag, so an existing environment keeps its version. */
export async function newEnvironmentVersion(
	organizationId: string,
	region: string,
): Promise<number> {
	const drives =
		(await organizationFlagEnabled(
			posthog,
			FEATURE_FLAGS.SANDBOX_OVERLAY_ROOT,
			organizationId,
		)) && (await regionHasDrives(region));
	return drives ? DRIVE_VERSION : FIRST_VERSION;
}
