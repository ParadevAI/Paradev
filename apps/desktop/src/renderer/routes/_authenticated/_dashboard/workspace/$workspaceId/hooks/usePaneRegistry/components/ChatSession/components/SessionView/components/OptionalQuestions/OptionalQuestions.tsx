import { Trans } from "@lingui/react/macro";
import { isBlockingApproval } from "@superset/chat/core";
import type { ApprovalRequest, Decision } from "@superset/chat/protocol";
import { Button } from "@superset/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@superset/ui/popover";
import { MessageCircleQuestion } from "lucide-react";
import {
	CHAT_COLUMN_CLASSNAME,
	CHAT_GUTTER_CLASSNAME,
} from "../../../../constants";
import { QuestionForm } from "../../../QuestionForm";

export function OptionalQuestions({
	approvals,
	onRespond,
}: {
	approvals: readonly ApprovalRequest[];
	onRespond: (id: string, decision: Decision) => void;
}) {
	const questions = approvals.filter(
		(item) =>
			item.status === "pending" &&
			!item.parentItemId &&
			!isBlockingApproval(item),
	);
	if (!questions.length) return null;
	return (
		<div className={CHAT_GUTTER_CLASSNAME}>
			<div className={CHAT_COLUMN_CLASSNAME}>
				<ul className="mb-1.5 max-h-28 divide-y divide-border/50 overflow-y-auto rounded-xl border border-border/60 bg-muted/30">
					{questions.map((item) => (
						<li
							className="flex items-center gap-1 py-1 pl-3 pr-1.5"
							key={item.id}
						>
							<Popover>
								<PopoverTrigger asChild>
									<button
										type="button"
										className="flex min-w-0 flex-1 items-center gap-2 rounded-md py-1 text-left text-[13px] text-muted-foreground hover:text-foreground"
										title={item.title}
									>
										<MessageCircleQuestion className="size-4 shrink-0" />
										<span className="min-w-0 flex-1 truncate">
											{item.title}
										</span>
										<span className="px-1 text-xs font-medium text-foreground">
											<Trans>Reply</Trans>
										</span>
									</button>
								</PopoverTrigger>
								<PopoverContent
									side="top"
									align="start"
									collisionPadding={12}
									className="max-h-[var(--radix-popover-content-available-height)] w-[min(28rem,calc(100vw-1.5rem))] overflow-y-auto rounded-xl border-0 p-0"
								>
									{item.form && (
										<QuestionForm
											item={item}
											form={item.form}
											onRespond={onRespond}
										/>
									)}
								</PopoverContent>
							</Popover>
							<Button
								type="button"
								size="sm"
								variant="ghost"
								className="h-7 px-2 text-xs text-muted-foreground"
								onClick={() => onRespond(item.id, { type: "decline" })}
							>
								<Trans>Skip</Trans>
							</Button>
						</li>
					))}
				</ul>
			</div>
		</div>
	);
}
