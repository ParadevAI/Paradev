import { useLingui } from "@lingui/react/macro";
import { useRouter } from "expo-router";
import { useCallback } from "react";
import { Alert } from "react-native";
import { useCloudWorkspaceActions } from "@/hooks/useCloudWorkspaceActions";

export function useArchiveAndLeave() {
	const { t } = useLingui();
	const router = useRouter();
	const { archive } = useCloudWorkspaceActions();

	return useCallback(
		(workspaceId: string) => {
			void archive(workspaceId).catch(() =>
				Alert.alert(t({ message: "Archive failed" })),
			);
			router.dismissTo("/(authenticated)/(home)");
		},
		[archive, router, t],
	);
}
