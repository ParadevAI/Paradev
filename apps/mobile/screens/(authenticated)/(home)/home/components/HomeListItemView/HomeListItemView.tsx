import { Trans } from "@lingui/react/macro";
import * as Haptics from "expo-haptics";
import { Box } from "lucide-react-native";
import { View } from "react-native";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { cn } from "@/lib/utils";
import type { HomeListItem } from "../../types";
import { NO_PROJECT_SECTION_ID } from "../../utils/buildHostSection";
import { projectGroupKey } from "../../utils/withProjectGroups";
import { CloudWorkspaceRow } from "../CloudWorkspaceRow";
import { FolderSectionHeader } from "../FolderSectionHeader";
import { HostLabel } from "../HostLabel";
import { HostOfflineView } from "../HostOfflineView";
import { ProjectGroupHeader } from "../ProjectGroupHeader";
import { ProjectSectionHeader } from "../ProjectSectionHeader";
import { SectionLabel } from "../SectionLabel";
import { HostListRow } from "./components/HostListRow";
import { ProjectGroupMenu } from "./components/ProjectGroupMenu";
import { ProjectHeaderMenu } from "./components/ProjectHeaderMenu";
import type { HomeListContext } from "./HomeListItemView.types";

const tap = () => void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

export function HomeListItemView({
	item,
	card,
	context,
}: {
	item: HomeListItem;
	card: boolean;
	context: HomeListContext;
}) {
	switch (item.kind) {
		case "sectionLabel":
			return <SectionLabel label={item.label} first={item.first} />;
		case "placeLabel":
			return (
				<HostLabel
					name={item.name}
					status={item.status}
					lastSeenAt={item.lastSeenAt}
					onRetry={item.retry ? context.onRetryPresence : undefined}
					first={item.first}
					collapsed={item.collapsed}
					count={item.count}
					attention={item.attention}
					onToggle={
						item.collapsible
							? () => {
									tap();
									context.onTogglePlace(item.placeId);
								}
							: undefined
					}
				/>
			);
		case "projectGroupHeader": {
			const groups = context.projectGroups;
			const { groupId } = item;
			return (
				<View className={item.first ? "pt-2" : "pt-5"}>
					{groupId === null ? (
						<ProjectGroupHeader name={item.name} />
					) : (
						<ProjectGroupMenu
							canCreate={groups.canCreate}
							onRename={() => void groups.rename(groupId)}
							onCreate={() => void groups.create()}
							onRemove={() => groups.remove(groupId)}
						>
							<ProjectGroupHeader
								name={item.name}
								section={{
									count: item.count,
									collapsed: item.collapsed,
									attention: item.attention,
									onToggle: () => {
										tap();
										groups.toggleCollapsed(groupId);
									},
								}}
							/>
						</ProjectGroupMenu>
					)}
				</View>
			);
		}
		case "projectGroupEmpty":
			return (
				<Text className="text-muted-foreground px-4 pb-1 text-[14px]">
					<Trans>No projects</Trans>
				</Text>
			);
		case "cloudRow":
			return (
				<CloudWorkspaceRow
					row={item.row}
					repoFullName={context.cloudRepoFullName(item.row.id)}
					showRepo={item.outsideProject}
					pullRequest={context.cloudPullRequest(item.row.id)}
					viewerId={context.viewerId}
					cache={context.cloudCache}
					onCopied={context.onCopied}
					card={card}
					grouped={item.grouped}
				/>
			);
		case "hostOffline":
			return (
				<View className="py-16">
					<HostOfflineView
						hostName={item.hostName}
						lastSeenAt={item.lastSeenAt}
					/>
				</View>
			);
		case "folderHeader": {
			const { folder } = item;
			const hostGroup = item.groups ? item : null;
			const actions =
				hostGroup && !item.offline
					? context.folderActionsFor(item.machineId)
					: null;
			return (
				<View className={item.offline ? "opacity-50" : undefined}>
					<FolderSectionHeader
						name={folder.name}
						color={folder.color}
						bar={item.bar}
						count={folder.workspaces.length}
						collapsed={item.collapsed}
						attention={item.attention}
						onToggle={() => {
							tap();
							context.onToggleSection(item.machineId, folder.key);
						}}
						menu={
							hostGroup && actions
								? {
										onRename: () =>
											void actions.renameFolder(
												hostGroup.groups.projectId,
												hostGroup.folder,
											),
										onSetColor: (color) =>
											actions.setFolderColor(
												hostGroup.groups.projectId,
												hostGroup.folder,
												color,
											),
										onDelete: () =>
											void actions.deleteFolder(
												hostGroup.groups.projectId,
												hostGroup.folder,
												hostGroup.groups.workspaces,
											),
									}
								: undefined
						}
					/>
				</View>
			);
		}
		case "projectHeader": {
			const isNoProject = item.projectId === NO_PROJECT_SECTION_ID;
			const groups = context.projectGroups;
			const groupKey = projectGroupKey(item);
			const header = (
				<ProjectSectionHeader
					name={item.name}
					iconUrl={item.iconUrl}
					icon={
						isNoProject ? (
							<Icon as={Box} className="text-muted-foreground size-4" />
						) : undefined
					}
					count={item.count}
					collapsed={item.collapsed}
					attention={item.attention}
					onToggle={() => {
						tap();
						context.onToggleSection(item.machineId, item.projectId);
					}}
					onNewWorkspace={
						item.offline || item.cloud
							? undefined
							: () => {
									tap();
									const target = item.target ?? {
										machineId: item.machineId,
										projectId: isNoProject ? null : item.projectId,
									};
									context.onNewWorkspace(target.projectId, target.machineId);
								}
					}
				/>
			);
			return (
				<View
					className={cn(
						item.afterLabel ? "pt-1" : "pt-4",
						item.offline && "opacity-50",
					)}
				>
					{groupKey ? (
						<ProjectHeaderMenu
							sections={groups.options}
							current={item.groupId ?? null}
							canCreate={groups.canCreate}
							onMove={(groupId) => groups.move(groupKey, groupId)}
							onCreate={() => void groups.create(groupKey)}
						>
							{header}
						</ProjectHeaderMenu>
					) : (
						header
					)}
				</View>
			);
		}
		case "workspace":
			return <HostListRow item={item} card={card} context={context} />;
	}
}
