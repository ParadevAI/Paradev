import { useLingui } from "@lingui/react/macro";
import { type ApprovalChoice, approvalChoices } from "@superset/chat/core";
import type { ApprovalRequest, Decision } from "@superset/chat/protocol";
import { Pressable, View } from "react-native";
import { Text } from "@/components/ui/text";
import { cn } from "@/lib/utils";

export function ApprovalActions({
	approval,
	command,
	sending,
	onDecide,
}: {
	approval: ApprovalRequest;
	command: boolean;
	sending: boolean;
	onDecide: (decision: Decision) => void;
}) {
	const { t } = useLingui();

	const labelFor = (choice: ApprovalChoice) => {
		switch (choice.wording) {
			case "allow":
				return t({ message: "Allow" });
			case "allow_for_session":
				return t({ message: "Allow for session" });
			case "decline":
				return t({ message: "Decline" });
			case "deny":
				return t({ message: "Deny" });
			case "open_link":
				return t({ message: "Open link" });
			case "run_once":
				return t({ message: "Run once" });
			case undefined:
				return choice.option.label;
		}
	};

	return (
		<View className="flex-row flex-wrap justify-end gap-2">
			{approvalChoices(approval, { command }).map((choice) => {
				const disabled = sending || choice.disabled === true;
				return (
					<Pressable
						accessibilityRole="button"
						accessibilityState={{ disabled }}
						className={cn(
							"max-w-full rounded-md px-3 py-1.5 active:opacity-70",
							choice.primary ? "bg-white" : "bg-white/10",
							disabled && "opacity-50",
						)}
						disabled={disabled}
						key={choice.key}
						onPress={() => onDecide(choice.decision)}
					>
						<Text
							className={cn(
								"text-[13px] font-medium",
								choice.primary ? "text-black" : "text-foreground",
							)}
						>
							{labelFor(choice)}
						</Text>
					</Pressable>
				);
			})}
		</View>
	);
}
