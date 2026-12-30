import { useLingui } from "@lingui/react/macro";
import type { ApprovalRequest, Decision } from "@superset/chat/protocol";
import { Pressable, View } from "react-native";
import { Text } from "@/components/ui/text";
import { cn } from "@/lib/utils";
import { type ApprovalOption, optionRole } from "../../utils/optionRole";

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

	const optionLabel = (option: ApprovalOption) => {
		if (command && option.kind === "reject_once" && option.label === "No")
			return t({ message: "Deny" });
		if (command && option.kind === "allow_once" && option.label === "Yes")
			return t({ message: "Run once" });
		return option.label;
	};

	const optionChoices = (options: readonly ApprovalOption[]): Choice[] => {
		const roles = options.map((option) => ({
			option,
			role: optionRole(option),
		}));
		const primary = roles.find(({ role }) => role === "allow_once")?.option;
		return [
			...roles.filter(({ role }) => role === "reject"),
			...roles.filter(({ role }) => role !== "reject"),
		].map(({ option }) => ({
			key: option.optionId,
			label: optionLabel(option),
			decision: { type: "option", optionId: option.optionId },
			primary: option === primary,
		}));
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
			? optionChoices(approval.options)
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
