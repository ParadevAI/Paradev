import { useLingui } from "@lingui/react/macro";
import type { ApprovalRequest } from "@superset/chat/protocol";
import type { LucideIcon } from "lucide-react-native";
import { View } from "react-native";
import { Badge } from "@/components/ui/badge";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";

export function ApprovalOutcome({
	approval,
	icon,
}: {
	approval: ApprovalRequest;
	icon: LucideIcon;
}) {
	const { t } = useLingui();
	const { decision, form, link, options, status, title } = approval;

	const outcome = () => {
		if (status === "stale") return t({ message: "Expired" });
		if (form && decision?.type !== "form") return t({ message: "Skipped" });
		switch (decision?.type) {
			case "accept":
				return link ? t({ message: "Opened" }) : t({ message: "Allowed" });
			case "accept_for_session":
				return t({ message: "Allowed for session" });
			case "decline":
				return link ? t({ message: "Declined" }) : t({ message: "Denied" });
			case "cancel":
				return t({ message: "Canceled" });
			case "option":
				return (
					options?.find((option) => option.optionId === decision.optionId)
						?.label ?? decision.optionId
				);
			default:
				return t({ message: "Answered" });
		}
	};

	return (
		<View className="flex-row items-center gap-1.5">
			<Icon as={icon} className="text-muted-foreground size-3" />
			<Text
				className="text-muted-foreground min-w-0 flex-1 text-xs"
				numberOfLines={1}
			>
				{title}
			</Text>
			<Badge
				className="max-w-[50%] shrink"
				variant={status === "stale" ? "outline" : "secondary"}
			>
				<Text className="shrink" numberOfLines={1}>
					{outcome()}
				</Text>
			</Badge>
		</View>
	);
}
