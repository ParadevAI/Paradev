import { DRIVE_VERSION, FIRST_VERSION } from "@superset/db/schema";
import { FEATURE_FLAGS } from "@superset/shared/constants";
import { posthog } from "../analytics";
import { organizationFlagEnabled } from "../feature-flags";

/** The one region with template drives; elsewhere new workspaces start as today. */
export const OVERLAY_ROOT_REGION = "sfo1";

/** The version a new environment records. The only read of the flag, so an existing environment keeps its version. */
export async function newEnvironmentVersion(
	organizationId: string,
	region: string,
): Promise<number> {
	if (region !== OVERLAY_ROOT_REGION) return FIRST_VERSION;
	const drives = await organizationFlagEnabled(
		posthog,
		FEATURE_FLAGS.SANDBOX_OVERLAY_ROOT,
		organizationId,
	);
	return drives ? DRIVE_VERSION : FIRST_VERSION;
}
