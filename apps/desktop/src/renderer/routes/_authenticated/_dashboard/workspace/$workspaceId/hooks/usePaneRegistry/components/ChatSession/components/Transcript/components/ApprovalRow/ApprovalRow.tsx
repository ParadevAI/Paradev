import { msg } from "@lingui/core/macro";
import { Trans } from "@lingui/react/macro";
import {
	type ApprovalOption,
	approvalCommand,
	approvalDetail,
	isUnrestrictedMode,
	shellCall,
} from "@superset/chat/core";
import type { ApprovalRequest, Decision, Item } from "@superset/chat/protocol";
import { i18n } from "@superset/i18n";
import { Badge } from "@superset/ui/badge";
import { Button } from "@superset/ui/button";
import { cn } from "@superset/ui/utils";
import {
	ChevronRight,
	MessageCircleQuestion,
	ShieldQuestion,
	SquareTerminal,
} from "lucide-react";
import { useId, useState } from "react";
import { useChatPaneActions } from "../../../../providers/ChatPaneActionsProvider";
import { QuestionForm } from "../../../QuestionForm";
import { useSessionMode } from "../../providers/SessionModeProvider";
import { ToolContentList } from "../ToolContentList";
import { ApprovalReason } from "./components/ApprovalReason";
import { AskerLabel } from "./components/AskerLabel";
import { CommandApproval } from "./components/CommandApproval";
import { LinkCard } from "./components/LinkCard";
import { OptionButtons } from "./components/OptionButtons";

const DECISION_ANSWERED = msg({
	message: "Answered",
});

function decisionLabel(
	decision: Decision | undefined,
	options: readonly ApprovalOption[],
): string {
	if (!decision) return i18n._(DECISION_ANSWERED);
	switch (decision.type) {
		case "accept":
			return i18n._(msg({ message: "Allowed" }));
		case "accept_for_session":
			return i18n._(
				msg({
					message: "Allowed for session",
				}),
			);
		case "decline":
			return i18n._(msg({ message: "Denied" }));
		case "cancel":
			return i18n._(msg({ message: "Canceled" }));
		case "option":
			return (
				options.find((option) => option.optionId === decision.optionId)
					?.label ?? decision.optionId
			);
		default:
			return i18n._(DECISION_ANSWERED);
	}
}

export function ApprovalRow({
	afterTarget = false,
	asker,
	item,
	onRespond,
	target,
}: {
	afterTarget?: boolean;
	asker?: string | undefined;
	item: ApprovalRequest;
	onRespond: (approvalId: string, decision: Decision) => void;
	target?: Item | undefined;
}) {
	const pending = item.status === "pending";
	const [expanded, setExpanded] = useState(false);
	const detailId = useId();
	const unrestricted = isUnrestrictedMode(useSessionMode());
	const { openQuestion } = useChatPaneActions();
	if (pending && item.form?.nonBlocking && !item.parentItemId && openQuestion) {
		return (
			<div className="flex flex-col items-start gap-1.5 text-sm">
				<p className="wrap-anywhere">{item.form.message}</p>
				<Button
					variant="outline"
					size="sm"
					onClick={() => openQuestion(item.id)}
				>
					<MessageCircleQuestion className="size-4" />
					<Trans>Reply</Trans>
				</Button>
			</div>
		);
	}
	const options = item.options ?? [];
	const execute = shellCall(target) !== undefined;
	const command = approvalCommand(item, target);
	const Icon = execute ? SquareTerminal : ShieldQuestion;
	const detail = approvalDetail(item, target) ?? [];
	const hasDetail = detail.length > 0;
	const actions =
		options.length > 0 ? (
			<OptionButtons
				command={!!command}
				item={{ ...item, options }}
				onRespond={onRespond}
			/>
		) : (
			<div className="flex flex-wrap items-center justify-end gap-2">
				<Button
					onClick={() => onRespond(item.id, { type: "decline" })}
					size="sm"
					variant="outline"
				>
					<Trans>Deny</Trans>
				</Button>
				<Button
					onClick={() => onRespond(item.id, { type: "accept_for_session" })}
					size="sm"
					variant="outline"
				>
					<Trans>Allow for session</Trans>
				</Button>
				<Button
					onClick={() => onRespond(item.id, { type: "accept" })}
					size="sm"
				>
					{command ? <Trans>Run once</Trans> : <Trans>Allow</Trans>}
				</Button>
			</div>
		);
	const card = item.form ? (
		<QuestionForm form={item.form} item={item} onRespond={onRespond} />
	) : item.link ? (
		<LinkCard
			afterTarget={afterTarget}
			item={item}
			onRespond={onRespond}
			url={item.link.url}
		/>
	) : pending && command ? (
		<CommandApproval
			key={item.id}
			item={item}
			command={command}
			unrestricted={unrestricted}
		>
			{actions}
		</CommandApproval>
	) : (
		<div
			className={cn(
				"flex flex-col gap-2.5",
				pending
					? "rounded-xl border border-warning/30 bg-warning/[0.04] p-3"
					: afterTarget
						? "px-1 py-0.5"
						: "rounded-xl border border-border/60 bg-muted/20 px-3 py-2",
			)}
		>
			<div className="flex min-w-0 items-center gap-2 text-sm">
				<Icon
					className={cn(
						"size-4 shrink-0",
						pending ? "text-warning" : "text-muted-foreground",
					)}
				/>
				{pending ? (
					<span className="font-medium">
						<Trans>Allow this action?</Trans>
					</span>
				) : (
					!afterTarget && (
						<span className="min-w-0 flex-1 truncate text-muted-foreground">
							{item.title}
						</span>
					)
				)}
				{item.status === "stale" && (
					<Badge className={cn(!afterTarget && "ml-auto")} variant="outline">
						<Trans>Expired</Trans>
					</Badge>
				)}
				{item.status === "answered" && (
					<Badge
						className={cn(
							"min-w-0 max-w-[50%] shrink",
							!afterTarget && "ml-auto",
						)}
						title={decisionLabel(item.decision, options)}
						variant="secondary"
					>
						<span className="min-w-0 truncate">
							{decisionLabel(item.decision, options)}
						</span>
					</Badge>
				)}
			</div>
			{pending && (
				<p
					className={cn(
						"break-words text-muted-foreground text-sm",
						execute && "max-h-60 overflow-y-auto whitespace-pre-wrap font-mono",
					)}
				>
					{item.title}
				</p>
			)}
			{pending && (item.reason || unrestricted) && (
				<ApprovalReason reason={item.reason} unrestricted={unrestricted} />
			)}
			{pending && hasDetail && (
				<button
					type="button"
					className="group flex items-center gap-1 self-start rounded py-1 text-[13px] text-muted-foreground hover:text-foreground"
					aria-expanded={expanded}
					aria-controls={expanded ? detailId : undefined}
					onClick={() => setExpanded(!expanded)}
				>
					<ChevronRight className="size-3.5 group-aria-expanded:rotate-90" />
					{detail.some((entry) => entry.type === "diff") ? (
						<Trans>Changes</Trans>
					) : (
						<Trans>Details</Trans>
					)}
				</button>
			)}
			{pending && hasDetail && expanded && (
				<div id={detailId} className="max-h-96 min-w-0 overflow-y-auto">
					<ToolContentList itemId={item.id} items={detail} />
				</div>
			)}
			{pending && actions}
		</div>
	);
	if (!asker) return card;
	return (
		<div className="flex flex-col gap-1">
			<AskerLabel name={asker} />
			{card}
		</div>
	);
}
