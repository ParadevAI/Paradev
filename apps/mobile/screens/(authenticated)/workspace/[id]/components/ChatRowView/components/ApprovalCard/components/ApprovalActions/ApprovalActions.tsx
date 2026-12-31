import { useLingui } from "@lingui/react/macro";
import { type ApprovalChoice, approvalChoices } from "@superset/chat/core";
import type { ApprovalRequest, Decision } from "@superset/chat/protocol";
import { Pressable, View } from "react-native";
import { Text } from "@/components/ui/text";
import { cn } from "@/lib/utils";

type Choice = {
	key: string;
	label: string;
	decision: Decision;
	primary?: boolean;
	disabled?: boolean;
};

export function ApprovalActions({
	approval,
	command,
	linkOpenable,
	sending,
	onDecide,
}: {
	approval: ApprovalRequest;
	command: boolean;
	linkOpenable: boolean;
	sending: boolean;
	onDecide: (decision: Decision) => void;
}) {
	const { t } = useLingui();

	const optionLabel = ({ option, wording }: ApprovalChoice) => {
		if (wording === "deny") return t({ message: "Deny" });
		if (wording === "run_once") return t({ message: "Run once" });
		return option.label;
	};

	const choices: Choice[] = approval.link
		? [
				{
					key: "decline",
					label: t({ message: "Decline" }),
					decision: { type: "decline" },
				},
				{
					key: "accept",
					label: t({ message: "Open link" }),
					decision: { type: "accept" },
					primary: true,
					disabled: !linkOpenable,
				},
			]
		: approval.options?.length
			? approvalChoices(approval.options, { command }).map((choice) => ({
					key: choice.option.optionId,
					label: optionLabel(choice),
					decision: { type: "option", optionId: choice.option.optionId },
					primary: choice.primary,
				}))
			: [
					{
						key: "decline",
						label: t({ message: "Deny" }),
						decision: { type: "decline" },
					},
					{
						key: "session",
						label: t({ message: "Allow for session" }),
						decision: { type: "accept_for_session" },
					},
					{
						key: "accept",
						label: command
							? t({ message: "Run once" })
							: t({ message: "Allow" }),
						decision: { type: "accept" },
						primary: true,
					},
				];

	return (
		<View className="flex-row flex-wrap justify-end gap-2">
			{choices.map((choice) => {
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
							{choice.label}
						</Text>
					</Pressable>
				);
			})}
		</View>
	);
}
