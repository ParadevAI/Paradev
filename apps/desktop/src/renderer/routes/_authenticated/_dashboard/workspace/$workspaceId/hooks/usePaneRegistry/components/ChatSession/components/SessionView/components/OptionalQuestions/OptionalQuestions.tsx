import { Trans } from "@lingui/react/macro";
import { isBlockingApproval, type SessionSnapshot } from "@superset/chat/core";
import type { ApprovalRequest, Decision } from "@superset/chat/protocol";
import { ComposerDisclosure } from "@superset/chat-ui/ComposerDisclosure";
import { Button } from "@superset/ui/button";
import { cn } from "@superset/ui/utils";
import { MessageCircleQuestion } from "lucide-react";
import { useEffect, useState } from "react";
import {
	CHAT_COLUMN_CLASSNAME,
	CHAT_GUTTER_CLASSNAME,
} from "../../../../constants";
import { QuestionForm } from "../../../QuestionForm";

function revealQuestion(element: HTMLLIElement | null) {
	element?.scrollIntoView({ block: "start", container: "nearest" });
}

export function OptionalQuestions({
	approvals,
	items,
	activeTurnId,
	onRespond,
	selectedId,
	onSelect,
}: {
	approvals: readonly ApprovalRequest[];
	items: SessionSnapshot["items"];
	activeTurnId: string | null;
	onRespond: (id: string, decision: Decision) => void;
	selectedId: string | null;
	onSelect: (id: string | null) => void;
}) {
	const questions = approvals.filter(
		(item) =>
			item.status === "pending" &&
			!item.parentItemId &&
			!isBlockingApproval(item),
	);
	const current = approvals.some(isBlockingApproval)
		? undefined
		: questions.find((item) => items.get(item.id)?.turnId === activeTurnId)?.id;
	const [minimized, setMinimized] = useState<string>();
	useEffect(() => {
		if (!activeTurnId) setMinimized(undefined);
	}, [activeTurnId]);
	const expanded = questions.some((q) => q.id === selectedId)
		? selectedId
		: minimized === current
			? undefined
			: current;
	if (!questions.length) return null;
	return (
		<div
			className={cn(
				CHAT_GUTTER_CLASSNAME,
				"mb-1.5 max-h-[45%] shrink-0 overflow-y-auto overscroll-contain",
			)}
		>
			<ul className={cn(CHAT_COLUMN_CLASSNAME, "flex flex-col gap-1.5")}>
				{questions.map((item) => (
					<li
						key={item.id}
						ref={expanded === item.id ? revealQuestion : undefined}
					>
						<ComposerDisclosure
							title={item.title}
							expandedTitle={<Trans>Question</Trans>}
							icon={<MessageCircleQuestion className="size-4 shrink-0" />}
							open={expanded === item.id}
							onOpenChange={(open) => {
								setMinimized(open ? undefined : current);
								onSelect(open ? item.id : null);
							}}
							collapsedActions={
								<Button
									type="button"
									size="sm"
									variant="ghost"
									className="h-7 px-2 text-xs text-muted-foreground"
									onClick={() => onRespond(item.id, { type: "decline" })}
								>
									<Trans>Skip</Trans>
								</Button>
							}
						>
							{item.form && (
								<QuestionForm
									item={item}
									form={item.form}
									onRespond={onRespond}
									composer={{ onEdit: () => onSelect(item.id) }}
								/>
							)}
						</ComposerDisclosure>
					</li>
				))}
			</ul>
		</div>
	);
}
