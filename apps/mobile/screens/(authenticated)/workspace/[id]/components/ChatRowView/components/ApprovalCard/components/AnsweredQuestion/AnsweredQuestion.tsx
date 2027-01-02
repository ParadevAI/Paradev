import { Plural, useLingui } from "@lingui/react/macro";
import { questionSummary } from "@superset/chat/core";
import type { ApprovalRequest } from "@superset/chat/protocol";
import { Check, MessageCircleQuestion } from "lucide-react-native";
import { useWindowDimensions, View } from "react-native";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { cn } from "@/lib/utils";
import { useOutcomeLabel } from "../../hooks/useOutcomeLabel";

const LINE_HEIGHT = 16;

export function AnsweredQuestion({
	approval,
	form,
}: {
	approval: ApprovalRequest;
	form: NonNullable<ApprovalRequest["form"]>;
}) {
	const { t } = useLingui();
	const outcomeLabel = useOutcomeLabel();
	const { fontScale } = useWindowDimensions();
	const largeText = fontScale > 1.5;
	const lineHeight = LINE_HEIGHT * fontScale;
	const summary = questionSummary(approval, form, { yes: t`Yes`, no: t`No` });

	return (
		<View className="w-full gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5">
			<View className={largeText ? "gap-1" : "flex-row items-start gap-2"}>
				<View
					className={cn(
						"flex-row items-start gap-2",
						!largeText && "min-w-0 flex-1",
					)}
				>
					<View className="justify-center" style={{ height: lineHeight }}>
						<Icon
							as={MessageCircleQuestion}
							className="text-muted-foreground size-4"
						/>
					</View>
					<Text className="text-muted-foreground min-w-0 flex-1 text-[13px]">
						{summary.asked > 1 ? (
							<Plural
								one="Asked # question"
								other="Asked # questions"
								value={summary.asked}
							/>
						) : (
							form.message
						)}
					</Text>
				</View>
				{summary.outcome ? (
					<Text
						className={cn("text-muted-foreground text-xs", largeText && "pl-6")}
					>
						{outcomeLabel(summary.outcome)}
					</Text>
				) : null}
			</View>
			{summary.answers.map(({ id, question, answer }) => (
				<View className="gap-1" key={id}>
					<Text className="text-muted-foreground pl-6 text-[13px]">
						{question}
					</Text>
					<View className="flex-row items-start gap-2">
						<View
							className="w-4 items-center justify-center"
							style={{ height: lineHeight }}
						>
							<Icon as={Check} className="text-muted-foreground size-3.5" />
						</View>
						<Text
							className="text-foreground min-w-0 flex-1 text-[13px]"
							selectable
						>
							{answer}
						</Text>
					</View>
				</View>
			))}
		</View>
	);
}
