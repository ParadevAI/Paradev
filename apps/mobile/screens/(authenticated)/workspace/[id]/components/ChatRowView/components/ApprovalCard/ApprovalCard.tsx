import { Trans } from "@lingui/react/macro";
import {
	approvalCommand,
	approvalDetail,
	commandPreview,
	detailBesideCommand,
	isUnrestrictedMode,
	shellCall,
	titleBesideCommand,
} from "@superset/chat/core";
import type { ApprovalRequest, Decision, Item } from "@superset/chat/protocol";
import { useItemBody } from "@superset/chat/react";
import {
	ExternalLink,
	ShieldQuestion,
	SquareTerminal,
} from "lucide-react-native";
import { useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { openUrl } from "@/lib/open-url";
import { cn } from "@/lib/utils";
import { ApprovalActions } from "./components/ApprovalActions";
import { ApprovalOutcome } from "./components/ApprovalOutcome";
import { ApprovalReason } from "./components/ApprovalReason";
import { AskerLabel } from "./components/AskerLabel";
import { CommandBox } from "./components/CommandBox";
import { QuestionForm } from "./components/QuestionForm";
import { ScrollBox } from "./components/ScrollBox";
import { useRespond } from "./hooks/useRespond";
import { detailText } from "./utils/detailText";

const DETAIL_CHARS = 600;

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
	const [expanded, setExpanded] = useState(false);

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

	const detail = useMemo(() => {
		// A link's detail repeats its address for clients that cannot show links.
		if (!pending || approval.form || link !== undefined) return "";
		return detailText(
			command
				? detailBesideCommand(approval, command)
				: approvalDetail(approval, target),
			expanded ? undefined : DETAIL_CHARS + 1,
		);
	}, [pending, approval, target, link, command, expanded]);

	const icon =
		link !== undefined ? ExternalLink : shell ? SquareTerminal : ShieldQuestion;

	if (!pending) {
		const outcome = (
			<ApprovalOutcome
				approval={approval}
				icon={icon}
				titleAbove={afterTarget && !approval.form}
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
	const deletion = command
		? commandPreview(command, approval.reason).deletion
		: undefined;
	const title = command
		? titleBesideCommand(approval, command)
		: approval.title;
	const long = detail.length > DETAIL_CHARS;

	return (
		<View className="w-full gap-3 rounded-xl border border-white/10 bg-[#1C1C1C] p-3">
			{asker ? <AskerLabel name={asker} /> : null}
			{command ? (
				<CommandBox command={command} deletion={deletion} />
			) : (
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
			)}
			{title ? (
				<ScrollBox>
					<Text
						className={cn(
							"text-muted-foreground text-[13px]",
							shell && !command && "font-mono text-xs",
						)}
						selectable
					>
						{title}
					</Text>
				</ScrollBox>
			) : null}
			{link !== undefined ? (
				<View className="rounded-lg bg-black/40 px-3 py-2">
					<Text className="text-foreground font-mono text-xs" selectable>
						{link}
					</Text>
				</View>
			) : null}
			{link === undefined && (approval.reason || unrestricted) ? (
				<ApprovalReason
					command={Boolean(command)}
					deletion={Boolean(deletion)}
					reason={approval.reason}
					unrestricted={unrestricted}
				/>
			) : null}
			{detail ? (
				<View className="gap-1.5 rounded-lg bg-black/40 px-3 py-2">
					<Text className="text-muted-foreground font-mono text-xs" selectable>
						{long && !expanded ? `${detail.slice(0, DETAIL_CHARS)}…` : detail}
					</Text>
					{long ? (
						<Pressable
							accessibilityRole="button"
							className="self-start active:opacity-60"
							hitSlop={8}
							onPress={() => setExpanded((open) => !open)}
						>
							<Text className="text-foreground text-xs font-medium">
								{expanded ? <Trans>Show less</Trans> : <Trans>Show more</Trans>}
							</Text>
						</Pressable>
					) : null}
				</View>
			) : null}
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
