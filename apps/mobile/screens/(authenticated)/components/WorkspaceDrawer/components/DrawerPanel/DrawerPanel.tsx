import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import { useMemo } from "react";
import { useComposerFocusStore } from "@/screens/(authenticated)/(home)/home/stores/composerFocusStore";
import { placeDetail } from "@/screens/(authenticated)/(home)/utils/placeDetail";
import { useOrganizations } from "@/screens/(authenticated)/hooks/useOrganizations";
import { useScopedWorkspaces } from "@/screens/(authenticated)/hooks/useScopedWorkspaces";
import { useWorkspaceDrawerStore } from "@/screens/(authenticated)/stores/workspaceDrawerStore";
import { noteChatOpen } from "@/screens/(authenticated)/workspace/[id]/utils/chatOpenStart";
import { DrawerMenu, type DrawerWorkspace } from "./components/DrawerMenu";

const HOME = "/(authenticated)/(home)";

export function DrawerPanel({
	activeWorkspaceId,
}: {
	activeWorkspaceId: string | null;
}) {
	const router = useRouter();
	const setOpen = useWorkspaceDrawerStore((state) => state.setOpen);
	const requestComposerFocus = useComposerFocusStore(
		(state) => state.requestFocus,
	);
	const { workspaces, detailOf, answer, retry } = useScopedWorkspaces({
		sort: "active",
	});
	const { activeOrganization, isLoadingOrganizations } = useOrganizations();

	const rows = useMemo<DrawerWorkspace[]>(
		() =>
			workspaces.map((workspace) => {
				const detail = detailOf(workspace);
				return {
					id: workspace.id,
					name: workspace.name,
					detail: placeDetail(detail),
					avatar: {
						name: detail.projectName ?? workspace.name,
						iconUrl: detail.projectIconUrl,
					},
					attention: detail.attention,
					creating: detail.creating,
					lastActiveAt: detail.lastActiveAt,
					unreachable: detail.unreachable,
					pinned: detail.pinned,
				};
			}),
		[workspaces, detailOf],
	);

	const leave = (navigate: () => void) => {
		void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
		setOpen(false);
		navigate();
	};

	return (
		<DrawerMenu
			workspaces={rows}
			answer={answer}
			onRetry={retry}
			activeWorkspaceId={activeWorkspaceId}
			organization={
				isLoadingOrganizations
					? null
					: { name: activeOrganization?.name, logo: activeOrganization?.logo }
			}
			onOpenWorkspace={(workspaceId) =>
				leave(() => {
					if (workspaceId === activeWorkspaceId) return;
					noteChatOpen(workspaceId, Date.now());
					// In place: the screen under the drawer changes with no transition.
					router.setParams({
						id: workspaceId,
						tab: undefined,
						fresh: undefined,
					});
				})
			}
			onHome={() => leave(() => router.dismissTo(HOME))}
			onSearch={() =>
				leave(() => router.push("/(authenticated)/(home)/search"))
			}
			onNewWorkspace={() =>
				leave(() => {
					router.dismissTo(HOME);
					requestComposerFocus();
				})
			}
			onSettings={() => leave(() => router.push("/(authenticated)/settings"))}
		/>
	);
}
