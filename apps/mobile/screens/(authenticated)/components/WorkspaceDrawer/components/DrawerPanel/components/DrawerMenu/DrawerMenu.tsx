import { useLingui } from "@lingui/react/macro";
import { Plus, Search } from "lucide-react-native";
import { useMemo } from "react";
import { FlatList, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/text";
import type { QueryAnswer } from "@/lib/query";
import { LoadFailedNotice } from "@/screens/(authenticated)/components/LoadFailedNotice";
import { OrganizationAvatar } from "@/screens/(authenticated)/components/OrganizationAvatar";
import { DrawerButton } from "./components/DrawerButton";
import { DrawerHomeRow } from "./components/DrawerHomeRow";
import { DrawerRow } from "./components/DrawerRow";
import type { DrawerWorkspace } from "./DrawerMenu.types";
import { drawerItems } from "./utils/drawerItems";

interface DrawerMenuProps {
	workspaces: readonly DrawerWorkspace[];
	/** An empty list is "none" only when answered. */
	answer: QueryAnswer;
	onRetry: () => void;
	activeWorkspaceId: string | null;
	/** Null while it is not known. */
	organization: { name?: string; logo?: string | null } | null;
	onOpenWorkspace: (workspaceId: string) => void;
	onHome: () => void;
	onSearch: () => void;
	onNewWorkspace: () => void;
	onSettings: () => void;
}

export function DrawerMenu({
	workspaces,
	answer,
	onRetry,
	activeWorkspaceId,
	organization,
	onOpenWorkspace,
	onHome,
	onSearch,
	onNewWorkspace,
	onSettings,
}: DrawerMenuProps) {
	const { t } = useLingui();
	const insets = useSafeAreaInsets();
	const pinnedLabel = t({ message: "Pinned" });

	const items = useMemo(
		() => drawerItems(workspaces, pinnedLabel),
		[workspaces, pinnedLabel],
	);

	return (
		<View
			className="flex-1"
			style={{ paddingTop: insets.top + 8, paddingBottom: insets.bottom + 8 }}
		>
			<View className="flex-row items-center justify-between px-4 pb-2">
				<DrawerButton
					icon={Search}
					accessibilityLabel={t({ message: "Search workspaces" })}
					onPress={onSearch}
					phLabel="drawer-search"
				/>
				<DrawerButton
					icon={Plus}
					accessibilityLabel={t({ message: "New workspace" })}
					onPress={onNewWorkspace}
					phLabel="drawer-new-workspace"
				/>
			</View>
			<FlatList
				className="flex-1"
				contentContainerClassName="px-2 pb-4"
				data={items}
				keyExtractor={(item) => item.key}
				ListHeaderComponent={
					<>
						<DrawerHomeRow onPress={onHome} />
						<View className="bg-border mx-3 my-2 h-px" />
					</>
				}
				renderItem={({ item }) => {
					if (item.kind === "label") {
						return (
							<Text
								accessibilityRole="header"
								className="text-muted-foreground px-3 pb-1 pt-3 text-[14px]"
							>
								{item.label}
							</Text>
						);
					}
					if (item.kind === "divider") {
						return <View className="bg-border mx-3 my-2 h-px" />;
					}
					return (
						<DrawerRow
							workspace={item.workspace}
							active={item.workspace.id === activeWorkspaceId}
							onPress={() => onOpenWorkspace(item.workspace.id)}
						/>
					);
				}}
				ListEmptyComponent={
					answer === "loading" ? (
						<View className="items-center py-16">
							<Spinner />
						</View>
					) : answer === "failed" ? (
						<View className="py-10">
							<LoadFailedNotice
								message={t({ message: "Could not load workspaces" })}
								onRetry={onRetry}
							/>
						</View>
					) : (
						<View className="items-center py-16">
							<Text className="text-muted-foreground text-[14px]">
								{t({ message: "No workspaces yet" })}
							</Text>
						</View>
					)
				}
			/>
			<View className="min-h-11 flex-row items-center px-4 pt-2">
				{organization ? (
					<Pressable
						accessibilityRole="button"
						accessibilityLabel={t({ message: "Settings" })}
						onPress={onSettings}
						hitSlop={6}
						className="min-w-0 flex-1 flex-row items-center gap-2.5 active:opacity-70"
						ph-label="drawer-settings"
					>
						<OrganizationAvatar
							name={organization.name}
							logo={organization.logo}
							size={30}
						/>
						<Text
							className="min-w-0 shrink text-[17px] font-medium"
							numberOfLines={1}
						>
							{organization.name ?? t({ message: "Organization" })}
						</Text>
					</Pressable>
				) : null}
			</View>
		</View>
	);
}
