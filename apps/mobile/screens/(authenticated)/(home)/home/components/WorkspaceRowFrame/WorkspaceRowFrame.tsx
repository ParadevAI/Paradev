import type { LucideIcon } from "lucide-react-native";
import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { cn } from "@/lib/utils";
import { ProjectAvatar } from "@/screens/(authenticated)/(home)/filter/components/ProjectAvatar";
import { LIST_GRID } from "@/screens/(authenticated)/(home)/utils/listGrid";
import type { GroupBarSpan } from "../../types";
import { GroupBar } from "../GroupBar";

export interface RowPullRequest {
	icon: LucideIcon;
	ink: string;
	label: string;
	onPress: () => void;
}

/**
 * A workspace row's layout, shared by host, Cloud and search rows, after
 * desktop's DashboardSidebarCloudRow: name, PR, status. The project's avatar
 * leads only where no project header names it.
 */
export function WorkspaceRowFrame({
	avatar = null,
	name,
	nameMuted = false,
	badge,
	trailing,
	pullRequest = null,
	status,
	card = false,
	grouped = false,
	bar = null,
	onPress,
	disabled = false,
	selected = false,
	accessibilityLabel,
	phLabel,
}: {
	avatar?: { name: string; iconUrl: string | null } | null;
	name: string;
	nameMuted?: boolean;
	/** Sits right after the name, e.g. the creator's avatar and the cloud glyph. */
	badge?: ReactNode;
	trailing?: ReactNode;
	pullRequest?: RowPullRequest | null;
	status: ReactNode;
	card?: boolean;
	grouped?: boolean;
	bar?: GroupBarSpan | null;
	onPress: () => void;
	disabled?: boolean;
	/** The row for what is on screen now, in a list that switches between rows. */
	selected?: boolean;
	accessibilityLabel: string;
	phLabel: string;
}) {
	const inGroup = !card && grouped;
	return (
		// Default press behavior on purpose: the system context-menu lift owns
		// the hold animation, and custom press feedback fights it.
		<Pressable
			className={cn(
				"bg-background web:hover:bg-accent/60 flex-row items-center gap-3 rounded-xl py-2 min-h-10",
				card
					? "px-3"
					: inGroup
						? LIST_GRID.rowPadding.grouped
						: LIST_GRID.rowPadding.plain,
				selected && "bg-accent",
			)}
			onPress={onPress}
			disabled={disabled}
			accessibilityState={{ disabled, selected }}
			accessibilityRole="button"
			accessibilityLabel={accessibilityLabel}
			accessibilityActions={
				pullRequest
					? [{ name: "openPullRequest", label: pullRequest.label }]
					: undefined
			}
			onAccessibilityAction={(event) => {
				if (event.nativeEvent.actionName === "openPullRequest") {
					pullRequest?.onPress();
				}
			}}
			ph-label={phLabel}
		>
			{bar && inGroup ? <GroupBar span={bar} /> : null}
			{avatar || !card ? (
				<View className="size-6 items-center justify-center">
					{avatar ? (
						<ProjectAvatar
							name={avatar.name}
							iconUrl={avatar.iconUrl}
							size={20}
						/>
					) : null}
				</View>
			) : null}
			<View className="min-w-0 flex-1 flex-row items-center gap-1.5">
				<Text
					className={cn(
						"shrink font-medium text-[15px]",
						nameMuted && "text-muted-foreground",
					)}
					numberOfLines={1}
				>
					{name}
				</Text>
				{badge}
			</View>
			{trailing}
			{pullRequest ? (
				<Button
					accessibilityLabel={pullRequest.label}
					ph-label="workspace-row-pull-request"
					variant="ghost"
					size="icon"
					className="size-6 rounded-md"
					hitSlop={10}
					onPress={pullRequest.onPress}
				>
					<Icon
						as={pullRequest.icon}
						className={cn("size-4", pullRequest.ink)}
						strokeWidth={1.75}
					/>
				</Button>
			) : null}
			<View className="min-w-6 items-end">{status}</View>
		</Pressable>
	);
}
