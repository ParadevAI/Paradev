import { FEATURE_FLAGS } from "@superset/shared/constants";
import { posthog } from "../analytics";
import { organizationFlagEnabled, propertyFlagEnabled } from "../feature-flags";

/** The one region with template drives; elsewhere new workspaces start as today. */
export const OVERLAY_ROOT_REGION = "sfo1";

/** Whether an organization's builds make template drives and its workspaces may use drives. */
export function overlayRootEnabled(organizationId: string): Promise<boolean> {
	return organizationFlagEnabled(
		posthog,
		FEATURE_FLAGS.SANDBOX_OVERLAY_ROOT,
		organizationId,
	);
}

/** Whether a new workspace of this environment, made by this user, starts on a drive. */
export async function environmentUsesDrive(args: {
	organizationId: string;
	environmentId: string;
	userId: string | null;
}): Promise<boolean> {
	return (
		(await overlayRootEnabled(args.organizationId)) &&
		propertyFlagEnabled(
			posthog,
			FEATURE_FLAGS.SANDBOX_DRIVE_ENVIRONMENT,
			args.userId ?? args.organizationId,
			{
				organization_id: args.organizationId,
				environment_id: args.environmentId,
				...(args.userId ? { user_id: args.userId } : {}),
			},
		)
	);
}
