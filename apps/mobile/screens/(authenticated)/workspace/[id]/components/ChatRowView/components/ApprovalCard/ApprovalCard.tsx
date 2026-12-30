import { Trans, useLingui } from "@lingui/react/macro";
import type {
	ApprovalRequest,
	Decision,
	Item,
	ToolCall,
} from "@superset/chat/protocol";
import { useItemBody } from "@superset/chat/react";
import {
	ExternalLink,
	ShieldQuestion,
	SquareTerminal,
} from "lucide-react-native";
import { useMemo, useState } from "react";
import { Linking, Pressable, View } from "react-native";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { cn } from "@/lib/utils";
import { modeMenuOption } from "@/screens/(authenticated)/utils/modeMenuOptions";
import { ApprovalActions } from "./components/ApprovalActions";
import { ApprovalOutcome } from "./components/ApprovalOutcome";
import { ApprovalReason } from "./components/ApprovalReason";
import { AskerLabel } from "./components/AskerLabel";
import { CommandBox } from "./components/CommandBox";
import { QuestionForm } from "./components/QuestionForm";
import { approvalCommand } from "./utils/approvalCommand";
import { dangerousDeletion } from "./utils/dangerousDeletion";
import { detailText } from "./utils/detailText";

const DETAIL_CHARS = 600;

export function ApprovalCard({
	sessionId,
	approval,
	asker,
	target,
	modeId,
	onRespond,
}: {
	sessionId?: string | undefined;
	approval: ApprovalRequest;
	asker?: string | undefined;
	/** The tool call that waits for this approval. */
	target?: Item | undefined;
	modeId?: string | undefined;
	onRespond?: (approvalId: string, decision: Decision) => Promise<void>;
}) {
	const { i18n } = useLingui();
	const [sending, setSending] = useState(false);
	const [expanded, setExpanded] = useState(false);

	const pending = approval.status === "pending";
	// A reopened chat holds the target without its input, so without its command.
	useItemBody(pending && target ? target : approval);

	const link = approval.link?.url;
	const execute =
		target?.kind === "tool_call" && (target as ToolCall).toolKind === "execute";
	const command =
		link === undefined ? approvalCommand(approval, target) : undefined;

	const detail = useMemo(() => {
		if (!pending || approval.form) return "";
		const shown = approval.detail?.filter(
			(entry) =>
				entry.type !== "terminal" ||
				entry.command !== command ||
				entry.output ||
				entry.exitCode != null,
		);
		return detailText(shown, expanded ? undefined : DETAIL_CHARS + 1);
	}, [pending, approval.form, approval.detail, command, expanded]);

	const icon =
		link !== undefined
			? ExternalLink
			: execute
				? SquareTerminal
				: ShieldQuestion;

	if (!pending) {
		const outcome = <ApprovalOutcome approval={approval} icon={icon} />;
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

	const unrestricted =
		link === undefined &&
		modeId !== undefined &&
		modeMenuOption({ id: modeId, label: modeId }, (message) => i18n._(message))
			.unrestricted;
	const deletion = command
		? dangerousDeletion(command, approval.reason)
		: undefined;
	const showTitle =
		!command ||
		(approval.title.trim() !== command.trim() &&
			approval.title !== approval.reason);
	const long = detail.length > DETAIL_CHARS;
	const respond = (decision: Decision) => {
		if (!onRespond) return;
		setSending(true);
		const opened =
			link && decision.type === "accept"
				? Linking.openURL(link)
				: Promise.resolve();
		void opened
			.then(() => onRespond(approval.id, decision))
			.catch(() => {})
			.finally(() => setSending(false));
	};

	return (
		<View className="w-full gap-3 rounded-xl border border-white/10 bg-[#1C1C1C] p-3">
			{asker ? <AskerLabel name={asker} /> : null}
			<View className="flex-row items-center gap-2">
				<Icon as={icon} className="text-muted-foreground size-4" />
				<Text className="text-foreground min-w-0 flex-1 text-[14px] font-medium">
					{link !== undefined ? (
						<Trans>Open this link?</Trans>
					) : command ? (
						<Trans>Run this command?</Trans>
					) : (
						<Trans>Allow this action?</Trans>
					)}
				</Text>
			</View>
			{showTitle ? (
				<Text
					className={cn(
						"text-muted-foreground text-[13px]",
						execute && !command && "font-mono text-xs",
					)}
					selectable
				>
					{approval.title}
				</Text>
			) : null}
			{command ? <CommandBox command={command} deletion={deletion} /> : null}
			{link !== undefined ? (
				<View className="rounded-lg bg-black/40 px-3 py-2">
					<Text className="text-foreground font-mono text-xs" selectable>
						{link}
					</Text>
				</View>
			) : null}
			{approval.reason || unrestricted ? (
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
					linkOpenable={link !== undefined && /^https?:\/\//i.test(link)}
					onDecide={respond}
					sending={sending}
				/>
			) : null}
		</View>
	);
}
