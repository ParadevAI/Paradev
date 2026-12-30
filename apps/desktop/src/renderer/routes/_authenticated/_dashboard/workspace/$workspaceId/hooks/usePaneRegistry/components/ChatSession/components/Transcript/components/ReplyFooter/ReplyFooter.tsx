import { Trans, useLingui } from "@lingui/react/macro";
import type { AgentMessage } from "@superset/chat/protocol";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@superset/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@superset/ui/tooltip";
import { Split } from "lucide-react";
import type { ChatForkTarget } from "../../../../types";
import { CopyButton } from "../../../CopyButton";
import { MessageTime } from "../MessageTime";

export function ReplyFooter({
	canForkToWorktree = true,
	partial = false,
	item,
	onFork,
	text,
}: {
	item: AgentMessage;
	text: string;
	onFork?: ((target: ChatForkTarget) => void) | undefined;
	canForkToWorktree?: boolean;
	partial?: boolean;
}) {
	const { t } = useLingui();
	return (
		<div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground/70">
			{text && (
				<CopyButton
					text={text}
					showLabel
					label={
						partial
							? t({ message: "Copy partial response" })
							: t({ message: "Copy response" })
					}
				/>
			)}
			{onFork && (
				<DropdownMenu>
					<Tooltip>
						<TooltipTrigger asChild>
							<DropdownMenuTrigger
								aria-label={t({ message: "Branch this conversation" })}
								className="rounded p-1 transition-colors hover:bg-secondary hover:text-foreground"
							>
								<Split className="size-3.5" />
							</DropdownMenuTrigger>
						</TooltipTrigger>
						<TooltipContent>
							<Trans>Branch this conversation</Trans>
						</TooltipContent>
					</Tooltip>
					<DropdownMenuContent align="start" className="w-72">
						<DropdownMenuItem
							className="flex-col items-start gap-0.5"
							onSelect={() => onFork("workspace")}
						>
							<span className="text-xs">
								<Trans>Branch in this workspace</Trans>
							</span>
							<span className="text-[11px] text-muted-foreground">
								<Trans>
									The agent copies the conversation; the branch opens in a new
									tab
								</Trans>
							</span>
						</DropdownMenuItem>
						{canForkToWorktree && (
							<DropdownMenuItem
								className="flex-col items-start gap-0.5"
								onSelect={() => onFork("worktree")}
							>
								<span className="text-xs">
									<Trans>Branch in a new worktree</Trans>
								</span>
								<span className="text-[11px] text-muted-foreground">
									<Trans>
										A new workspace off this branch, with the conversation
										handed to a fresh agent
									</Trans>
								</span>
							</DropdownMenuItem>
						)}
					</DropdownMenuContent>
				</DropdownMenu>
			)}
			{item.model && (
				<span
					className="min-w-0 max-w-48 truncate text-[11px]"
					title={item.model}
				>
					{item.model}
				</span>
			)}
			<MessageTime atMs={item.completedAtMs ?? item.startedAtMs} />
		</div>
	);
}
