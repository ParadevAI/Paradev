import { View } from "react-native";
import { RowLink } from "@/components/RowLink";
import { Text } from "@/components/ui/text";
import type { HostWorkspaceItem } from "@/hooks/useHostWorkspaces";
import { WorkspaceRowFrame } from "@/screens/(authenticated)/(home)/home/components/WorkspaceRowFrame";
import { WorkspaceStatus } from "@/screens/(authenticated)/(home)/home/components/WorkspaceStatus";
import { useAttentionLabel } from "@/screens/(authenticated)/(home)/home/hooks/useAttentionLabel";
import type { TerminalAttention } from "@/screens/(authenticated)/(home)/home/hooks/useHostTerminals";
import { placeDetail } from "@/screens/(authenticated)/(home)/utils/placeDetail";

export function SearchResultRow({
	workspace,
	placeName,
	projectName,
	attention,
	creating,
	unreachable,
	onOpen,
}: {
	workspace: HostWorkspaceItem;
	placeName: string;
	projectName: string | null;
	attention: TerminalAttention | null;
	creating: boolean;
	unreachable: boolean;
	onOpen: () => void;
}) {
	const attentionLabel = useAttentionLabel();
	return (
		<RowLink href={`/workspace/${workspace.id}`}>
			<View className={unreachable ? "opacity-50" : undefined}>
				<WorkspaceRowFrame
					avatar={{ name: projectName ?? workspace.name, iconUrl: null }}
					name={workspace.name}
					trailing={
						<Text
							className="text-muted-foreground max-w-[40%] text-[12px]"
							numberOfLines={1}
						>
							{placeDetail({ placeName, projectName })}
						</Text>
					}
					status={<WorkspaceStatus attention={attention} creating={creating} />}
					onPress={onOpen}
					disabled={unreachable}
					accessibilityLabel={[
						workspace.name,
						placeDetail({ placeName, projectName }),
						attention ? attentionLabel(attention) : null,
					]
						.filter(Boolean)
						.join(", ")}
					phLabel="search-workspace-row"
				/>
			</View>
		</RowLink>
	);
}
