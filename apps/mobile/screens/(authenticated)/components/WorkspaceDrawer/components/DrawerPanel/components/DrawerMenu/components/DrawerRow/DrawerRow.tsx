import { Pressable, View } from "react-native";
import { Text } from "@/components/ui/text";
import { cn } from "@/lib/utils";
import { ProjectAvatar } from "@/screens/(authenticated)/(home)/filter/components/ProjectAvatar";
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
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={[
				workspace.name,
				workspace.detail,
				workspace.attention ? attentionLabel(workspace.attention) : null,
			]
				.filter(Boolean)
				.join(", ")}
			accessibilityState={{
				selected: active,
				disabled: workspace.unreachable,
			}}
			disabled={workspace.unreachable}
			onPress={onPress}
			className={cn(
				"web:hover:bg-accent/60 min-h-12 flex-row items-center gap-3 rounded-2xl px-3 py-2 active:bg-accent",
				active && "bg-accent",
				workspace.unreachable && "opacity-50",
			)}
			ph-label="drawer-workspace-row"
		>
			<ProjectAvatar
				name={workspace.avatar.name}
				iconUrl={workspace.avatar.iconUrl}
				size={28}
			/>
			<Text
				className="min-w-0 flex-1 text-[17px] font-medium"
				numberOfLines={1}
			>
				{workspace.name}
			</Text>
			<View className="min-w-3 items-end">
				<WorkspaceStatus
					attention={workspace.attention}
					creating={workspace.creating}
				/>
			</View>
		</Pressable>
	);
}
