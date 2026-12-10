import { cloudWorkspacesEnabled } from "@superset/shared/billing";
import { FEATURE_FLAGS } from "@superset/shared/constants";
import { useFeatureFlagEnabled } from "posthog-js/react";
import { useCurrentPlan } from "renderer/hooks/useCurrentPlan";

/** Whether this window's organization has cloud workspaces; undefined until its plan loads. */
export function useCloudWorkspacesEnabled(): boolean | undefined {
	const { activePlan } = useCurrentPlan();
	const flag = useFeatureFlagEnabled(FEATURE_FLAGS.CLOUD_WORKSPACES);
	return cloudWorkspacesEnabled(activePlan, flag);
}
