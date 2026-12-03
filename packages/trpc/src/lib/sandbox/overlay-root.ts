import { FEATURE_FLAGS } from "@superset/shared/constants";
import { posthog } from "../analytics";
import { organizationFlagEnabled } from "../feature-flags";

/** Whether an organization's new workspaces use the overlay root. Read once, at provision or release. */
export function overlayRootEnabled(organizationId: string): Promise<boolean> {
	return organizationFlagEnabled(
		posthog,
		FEATURE_FLAGS.SANDBOX_OVERLAY_ROOT,
		organizationId,
	);
}
