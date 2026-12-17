import { FEATURE_FLAGS } from "@superset/shared/constants";
import { useFeatureFlagVariantKey } from "posthog-js/react";

export function useNewWorkspacePage(): boolean {
	return (
		useFeatureFlagVariantKey(FEATURE_FLAGS.NEW_WORKSPACE_PAGE) !== "control"
	);
}
