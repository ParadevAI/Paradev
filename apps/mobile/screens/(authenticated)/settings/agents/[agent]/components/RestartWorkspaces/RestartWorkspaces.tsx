import { Trans, useLingui } from "@lingui/react/macro";
import { ActivityIndicator, View } from "react-native";
import { Text } from "@/components/ui/text";
import { ListRow } from "@/screens/(authenticated)/components/ListRow";

export function RestartWorkspaces({
	workspaces,
	restartingId,
	restartedIds,
	onRestart,
}: {
	workspaces: readonly { id: string; name: string }[];
	restartingId: string | null;
	restartedIds: ReadonlySet<string>;
	onRestart: (workspace: { id: string; name: string }) => void;
}) {
	const { t } = useLingui();
	return (
		<View>
			<Text variant="muted" className="pb-2">
				<Trans>
					Agents that are already running keep the sign-in they started with.
					Restart a workspace to use the new one.
				</Trans>
			</Text>
			{workspaces.map((workspace, index) => {
				const restarted = restartedIds.has(workspace.id);
				const restarting = restartingId === workspace.id;
				return (
					<ListRow
						key={workspace.id}
						label={workspace.name}
						trailing={
							<>
								{restarting ? <ActivityIndicator size="small" /> : null}
								<Text
									variant={restarted || restarting ? "muted" : "default"}
									className="font-medium"
								>
									{restarted
										? t({ message: "Restarted" })
										: restarting
											? t({ message: "Restarting…" })
											: t({ message: "Restart" })}
								</Text>
							</>
						}
						onPress={
							restarted || restartingId !== null
								? undefined
								: () => onRestart(workspace)
						}
						isLast={index === workspaces.length - 1}
					/>
				);
			})}
		</View>
	);
}
