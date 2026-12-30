import { View } from "react-native";
import { WorkspaceRowFrame } from "@/screens/(authenticated)/(home)/home/components/WorkspaceRowFrame";
import { WorkspaceStatus } from "@/screens/(authenticated)/(home)/home/components/WorkspaceStatus";
import { useAttentionLabel } from "@/screens/(authenticated)/(home)/home/hooks/useAttentionLabel";
import type { DrawerWorkspace } from "../../DrawerMenu.types";

interface DrawerRowProps {
	workspace: DrawerWorkspace;
	active: boolean;
	onPress: () => void;
}

export function DrawerRow({ workspace, active, onPress }: DrawerRowProps) {
	const attentionLabel = useAttentionLabel();
	return (
		<View className={workspace.unreachable ? "px-1 opacity-50" : "px-1"}>
			<WorkspaceRowFrame
				card
				avatar={workspace.avatar}
				name={workspace.name}
				status={
					<WorkspaceStatus
						attention={workspace.attention}
						creating={workspace.creating}
						lastActiveAt={workspace.lastActiveAt}
					/>
				}
				onPress={onPress}
				disabled={workspace.unreachable}
				selected={active}
				accessibilityLabel={[
					workspace.name,
					workspace.detail,
					workspace.attention ? attentionLabel(workspace.attention) : null,
				]
					.filter(Boolean)
					.join(", ")}
				phLabel="drawer-workspace-row"
			/>
		</View>
	);
}
