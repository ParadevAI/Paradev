import { Trans } from "@lingui/react/macro";
import { Info, TriangleAlert } from "lucide-react-native";
import { View } from "react-native";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { cn } from "@/lib/utils";

export function ApprovalReason({
	reason,
	unrestricted,
	command,
	deletion,
}: {
	reason: string | undefined;
	unrestricted: boolean;
	command: boolean;
	deletion: boolean;
}) {
	return (
		<View className="flex-row items-start gap-2">
			<Icon
				as={command ? TriangleAlert : Info}
				className={cn(
					"mt-0.5 size-4",
					command ? "text-amber-500" : "text-muted-foreground",
				)}
			/>
			<View className="min-w-0 flex-1 gap-1">
				{unrestricted ? (
					<Text className="text-foreground text-[13px] font-medium">
						<Trans>Still asks in Full access mode</Trans>
					</Text>
				) : null}
				{deletion ? (
					<Text className="text-foreground text-[13px]">
						<Trans>
							An empty path variable could cause this command to delete the
							wrong folder.
						</Trans>
					</Text>
				) : null}
				{reason ? (
					<Text
						className={cn(
							"text-muted-foreground",
							deletion ? "text-xs" : "text-[13px]",
						)}
						selectable
					>
						{reason}
					</Text>
				) : unrestricted && !command ? (
					<Text className="text-muted-foreground text-[13px]">
						<Trans>
							Full access skips most approvals, but the agent still asks before
							some risky actions.
						</Trans>
					</Text>
				) : null}
			</View>
		</View>
	);
}
