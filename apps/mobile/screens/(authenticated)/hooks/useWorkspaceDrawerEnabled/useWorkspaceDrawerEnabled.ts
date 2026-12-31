import { FEATURE_FLAGS } from "@superset/shared/constants";
import { useFeatureFlagEnabled } from "posthog-react-native";

export function useWorkspaceDrawerEnabled(): boolean {
	return useFeatureFlagEnabled(FEATURE_FLAGS.MOBILE_WORKSPACE_DRAWER, false);
}
