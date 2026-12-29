import { useLingui } from "@lingui/react/macro";
import type { SessionGoal } from "@superset/chat/protocol";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@superset/ui/dropdown-menu";
import { cn } from "@superset/ui/utils";
import { Goal } from "lucide-react";
import { useId } from "react";
import {
	MENU_PANEL_CLASS,
	MENU_ROW_CLASS,
	PILL_TRIGGER_CLASS,
} from "renderer/routes/_authenticated/components/AgentComposer/constants";

const STATUS_TINT: Record<SessionGoal["status"], string> = {
	active: "text-highlight",
	paused: "text-muted-foreground",
	blocked: "text-warning",
	limited: "text-warning",
	complete: "text-success",
};

export function GoalPill({
	goal,
	iconOnly,
	onPause,
	onResume,
	onClear,
}: {
	goal: SessionGoal;
	iconOnly?: boolean;
	onPause: () => void;
	onResume: () => void;
	onClear: () => void;
}) {
	const { t } = useLingui();
	const objectiveId = useId();
	const { actions, objective, status } = goal;
	const label = {
		active: t({ message: "Goal" }),
		paused: t({ message: "Goal paused" }),
		blocked: t({ message: "Goal blocked" }),
		limited: t({ message: "Goal limit reached" }),
		complete: t({ message: "Goal complete" }),
	}[status];
	const tint = STATUS_TINT[status];
	const complete = status === "complete";
	const canPause = status === "active" && actions.includes("pause");
	const canResume =
		!complete && status !== "active" && actions.includes("resume");
	const canClear = actions.includes("clear");

	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<button
					className={PILL_TRIGGER_CLASS}
					data-footer-label
					data-testid="goal-pill"
					title={iconOnly ? label : undefined}
					type="button"
				>
					<Goal aria-hidden className={cn("size-3.5 shrink-0", tint)} />
					<output
						className={iconOnly ? "sr-only" : cn("truncate", tint)}
						data-footer-label={iconOnly ? undefined : true}
					>
						{label}
					</output>
				</button>
			</DropdownMenuTrigger>
			<DropdownMenuContent
				align="start"
				aria-describedby={objectiveId}
				className={cn(MENU_PANEL_CLASS, "w-[300px] p-1.5")}
				side="top"
			>
				<DropdownMenuLabel className="flex flex-col gap-1 px-2 pt-1.5 pb-2 font-normal">
					<span
						className={cn(
							"flex items-center gap-1.5 font-medium text-[12px]",
							tint,
						)}
					>
						<Goal aria-hidden className="size-3.5 shrink-0" />
						{label}
					</span>
					<span
						className="max-h-40 overflow-y-auto whitespace-pre-wrap break-words text-[13px] text-foreground/90 leading-snug"
						id={objectiveId}
					>
						{objective}
					</span>
				</DropdownMenuLabel>
				{(canPause || canResume || canClear) && <DropdownMenuSeparator />}
				{canPause && (
					<DropdownMenuItem className={MENU_ROW_CLASS} onSelect={onPause}>
						{t({ message: "Pause" })}
					</DropdownMenuItem>
				)}
				{canResume && (
					<DropdownMenuItem className={MENU_ROW_CLASS} onSelect={onResume}>
						{t({ message: "Resume" })}
					</DropdownMenuItem>
				)}
				{canClear && (
					<DropdownMenuItem className={MENU_ROW_CLASS} onSelect={onClear}>
						{complete
							? t({ message: "Dismiss" })
							: t({ message: "Clear", context: "remove the goal" })}
					</DropdownMenuItem>
				)}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
