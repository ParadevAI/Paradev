import { FEATURE_FLAGS } from "@superset/shared/constants";
import { posthog } from "../analytics";
import { organizationFlagEnabled } from "../feature-flags";

/** The one region with template drives; elsewhere new workspaces start as today. */
export const OVERLAY_ROOT_REGION = "sfo1";

/** Whether an organization's new workspaces use the overlay root. Read once, at provision or release. */
export function overlayRootEnabled(organizationId: string): Promise<boolean> {
	return organizationFlagEnabled(
		posthog,
		FEATURE_FLAGS.SANDBOX_OVERLAY_ROOT,
		organizationId,
	);
}
