import { useLingui } from "@lingui/react/macro";
import { approvalOutcome } from "@superset/chat/core";
import type { ApprovalRequest } from "@superset/chat/protocol";
import type { LucideIcon } from "lucide-react-native";
import { useWindowDimensions, View } from "react-native";
import { Badge } from "@/components/ui/badge";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { cn } from "@/lib/utils";

export function ApprovalOutcome({
	approval,
	titleAbove = false,
	icon,
}: {
	approval: ApprovalRequest;
	titleAbove?: boolean;
	icon: LucideIcon;
}) {
	const { t } = useLingui();
	const { status, title } = approval;
	const largeText = useWindowDimensions().fontScale > 1.5;
	const stacked = largeText && !titleAbove;

	const label = () => {
		const outcome = approvalOutcome(approval);
		switch (outcome.kind) {
			case "allowed":
				return t({ message: "Allowed" });
			case "allowed_for_session":
				return t({ message: "Allowed for session" });
			case "answered":
				return t({ message: "Answered" });
			case "canceled":
				return t({ message: "Canceled" });
			case "declined":
				return t({ message: "Declined" });
			case "denied":
				return t({ message: "Denied" });
			case "expired":
				return t({ message: "Expired" });
			case "opened":
				return t({ message: "Opened" });
			case "skipped":
				return t({ message: "Skipped" });
			case "option":
				return outcome.label;
		}
	};

	return (
		<View
			className={cn(
				"gap-1.5",
				stacked ? "items-start" : "flex-row items-center",
			)}
		>
			<View
				className={cn(
					"flex-row items-center gap-1.5",
					stacked ? "w-full" : !titleAbove && "min-w-0 flex-1",
				)}
			>
				<Icon as={icon} className="text-muted-foreground size-3" />
				{titleAbove ? null : (
					<Text
						className="text-muted-foreground min-w-0 flex-1 text-xs"
						numberOfLines={1}
					>
						{title}
					</Text>
				)}
			</View>
			<Badge
				className={cn(
					"shrink",
					largeText && "rounded-2xl px-3",
					stacked ? "max-w-full" : !titleAbove && "max-w-[50%]",
				)}
				variant={status === "stale" ? "outline" : "secondary"}
			>
				<Text className="shrink" numberOfLines={largeText ? 2 : 1}>
					{label()}
				</Text>
			</Badge>
		</View>
	);
}
