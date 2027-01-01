import { Trans } from "@lingui/react/macro";
import { View } from "react-native";
import { Text } from "@/components/ui/text";
import { WorkspaceRestart } from "./components/WorkspaceRestart";

export function RestartWorkspaces({
	workspaces,
	restartedIds,
	onRestarted,
}: {
	workspaces: readonly { id: string; name: string }[];
	restartedIds: ReadonlySet<string>;
	onRestarted: (workspaceId: string) => void;
}) {
	return (
		<View>
			<Text variant="muted" className="pb-2">
				<Trans>
					Agents that are already running keep the sign-in they started with.
					Restart a workspace to use the new one.
				</Trans>
			</Text>
			{workspaces.map((workspace, index) => (
				<WorkspaceRestart
					key={workspace.id}
					workspace={workspace}
					restarted={restartedIds.has(workspace.id)}
					onRestarted={onRestarted}
					isLast={index === workspaces.length - 1}
				/>
			))}
		</View>
	);
}
