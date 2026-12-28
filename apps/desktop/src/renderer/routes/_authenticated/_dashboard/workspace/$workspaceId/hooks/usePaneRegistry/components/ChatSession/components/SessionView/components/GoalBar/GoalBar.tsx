import { Trans } from "@lingui/react/macro";
import type { SessionGoal } from "@superset/chat/protocol";
import { Button } from "@superset/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@superset/ui/tooltip";
import { Goal } from "lucide-react";
import type { ReactNode } from "react";

const STATUS_LABEL: Record<SessionGoal["status"], ReactNode> = {
	active: <Trans>Goal</Trans>,
	paused: <Trans>Goal paused</Trans>,
	blocked: <Trans>Goal blocked</Trans>,
	limited: <Trans>Goal limit reached</Trans>,
	complete: <Trans>Goal complete</Trans>,
};

export function GoalBar({
	goal,
	onPause,
	onResume,
	onClear,
}: {
	goal: SessionGoal;
	onPause: () => void;
	onResume: () => void;
	onClear: () => void;
}) {
	const { actions, objective, status } = goal;
	const complete = status === "complete";
	const action = (label: ReactNode, onClick: () => void) => (
		<Button
			className="h-6 px-1.5 font-normal text-muted-foreground text-xs hover:text-foreground"
			onClick={onClick}
			size="sm"
			variant="ghost"
		>
			{label}
		</Button>
	);
	return (
		<div
			className="flex flex-wrap items-center gap-x-1.5 py-0.5 pr-1 pl-2 text-muted-foreground text-xs"
			data-testid="goal-bar"
		>
			<div className="flex min-w-0 flex-[1_1_12rem] items-center gap-1.5">
				<Goal aria-hidden className="size-3.5 shrink-0" />
				<output className="shrink-0 font-medium text-foreground">
					{STATUS_LABEL[status]}
				</output>
				<Tooltip>
					<TooltipTrigger asChild>
						<span className="min-w-0 flex-1 truncate">{objective}</span>
					</TooltipTrigger>
					<TooltipContent className="max-w-sm whitespace-pre-wrap break-words">
						{objective}
					</TooltipContent>
				</Tooltip>
			</div>
			<div className="ml-auto flex shrink-0 items-center">
				{status === "active" &&
					actions.includes("pause") &&
					action(<Trans>Pause</Trans>, onPause)}
				{status !== "active" &&
					!complete &&
					actions.includes("resume") &&
					action(<Trans>Resume</Trans>, onResume)}
				{actions.includes("clear") &&
					action(
						complete ? (
							<Trans>Dismiss</Trans>
						) : (
							<Trans context="remove the goal">Clear</Trans>
						),
						onClear,
					)}
			</div>
		</div>
	);
}
