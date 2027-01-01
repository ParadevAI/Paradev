import { Trans } from "@lingui/react/macro";
import {
	approvalCommand,
	approvalDetail,
	isUnrestrictedMode,
	shellCall,
} from "@superset/chat/core";
import type { ApprovalRequest, Decision, Item } from "@superset/chat/protocol";
import { useItemBody } from "@superset/chat/react";
import {
	ExternalLink,
	ShieldQuestion,
	SquareTerminal,
} from "lucide-react-native";
import { View } from "react-native";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { openUrl } from "@/lib/open-url";
import { cn } from "@/lib/utils";
import { AnsweredQuestion } from "./components/AnsweredQuestion";
import { ApprovalActions } from "./components/ApprovalActions";
import { ApprovalDetail } from "./components/ApprovalDetail";
import { ApprovalOutcome } from "./components/ApprovalOutcome";
import { ApprovalReason } from "./components/ApprovalReason";
import { AskerLabel } from "./components/AskerLabel";
import { CommandApproval } from "./components/CommandApproval";
import { QuestionForm } from "./components/QuestionForm";
import { ScrollBox } from "./components/ScrollBox";
import { useRespond } from "./hooks/useRespond";

export function ApprovalCard({
	sessionId,
	afterTarget = false,
	approval,
	asker,
	target,
	modeId,
	onRespond,
}: {
	sessionId?: string | undefined;
	afterTarget?: boolean;
	approval: ApprovalRequest;
	asker?: string | undefined;
	/** The tool call that waits for this approval. */
	target?: Item | undefined;
	modeId?: string | undefined;
	onRespond?: (approvalId: string, decision: Decision) => Promise<void>;
}) {
	const { respond, sending } = useRespond({
		approval,
		onRespond,
		openLink: openUrl,
	});

	const pending = approval.status === "pending";
	const link = approval.link?.url;
	const shell = link === undefined ? shellCall(target) : undefined;
	const command = approvalCommand(approval, shell);
	// A reopened chat holds the call without its body, so without its command or diff.
	useItemBody(pending && link === undefined ? target : undefined);

	const icon =
		link !== undefined ? ExternalLink : shell ? SquareTerminal : ShieldQuestion;

	if (!pending) {
		const outcome = approval.form ? (
			<AnsweredQuestion approval={approval} form={approval.form} />
		) : (
			<ApprovalOutcome
				approval={approval}
				icon={icon}
				titleAbove={afterTarget}
			/>
		);
		if (!asker) return outcome;
		return (
			<View className="gap-1">
				<AskerLabel name={asker} />
				{outcome}
			</View>
		);
	}

	if (approval.form) {
		return (
			<QuestionForm
				approval={approval}
				sessionId={sessionId}
				asker={asker}
				form={approval.form}
				onRespond={onRespond}
			/>
		);
	}

	const unrestricted = link === undefined && isUnrestrictedMode(modeId);

	return (
		<View className="w-full gap-3 rounded-xl border border-white/10 bg-[#1C1C1C] p-3">
			{asker ? <AskerLabel name={asker} /> : null}
			{command ? (
				<CommandApproval
					approval={approval}
					command={command}
					unrestricted={unrestricted}
				/>
			) : (
				<>
					<View className="flex-row items-center gap-2">
						<Icon as={icon} className="text-muted-foreground size-4" />
						<Text className="text-foreground min-w-0 flex-1 text-[14px] font-medium">
							{link !== undefined ? (
								<Trans>Open this link?</Trans>
							) : (
								<Trans>Allow this action?</Trans>
							)}
						</Text>
					</View>
					<ScrollBox>
						<Text
							className={cn(
								"text-muted-foreground text-[13px]",
								shell && "font-mono text-xs",
							)}
							selectable
						>
							{approval.title}
						</Text>
					</ScrollBox>
					{link !== undefined ? (
						<View className="rounded-lg bg-black/40 px-3 py-2">
							<Text className="text-foreground font-mono text-xs" selectable>
								{link}
							</Text>
						</View>
					) : (
						<>
							{approval.reason || unrestricted ? (
								<ApprovalReason
									command={false}
									deletion={false}
									reason={approval.reason}
									unrestricted={unrestricted}
								/>
							) : null}
							<ApprovalDetail detail={approvalDetail(approval, target)} />
						</>
					)}
				</>
			)}
			{onRespond ? (
				<ApprovalActions
					approval={approval}
					command={Boolean(command)}
					onDecide={(decision) => void respond(decision)}
					sending={sending}
				/>
			) : null}
		</View>
	);
}
