import { useLingui } from "@lingui/react/macro";
import type { SessionGoal } from "@superset/chat/protocol";
import { Popover, PopoverContent, PopoverTrigger } from "@superset/ui/popover";
import { cn } from "@superset/ui/utils";
import { Goal } from "lucide-react";
import { useId, useRef, useState } from "react";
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

const ACTION_CLASS = cn(
	MENU_ROW_CLASS,
	"flex w-full cursor-pointer items-center text-left outline-none hover:bg-accent focus-visible:bg-accent",
);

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
	const panelRef = useRef<HTMLDivElement>(null);
	const [open, setOpen] = useState(false);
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
	const action = (name: string, run: () => void) => (
		<button
			className={ACTION_CLASS}
			onClick={() => {
				setOpen(false);
				run();
			}}
			type="button"
		>
			{name}
		</button>
	);

	return (
		<Popover onOpenChange={setOpen} open={open}>
			<PopoverTrigger asChild>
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
			</PopoverTrigger>
			<PopoverContent
				align="start"
				aria-describedby={objectiveId}
				aria-label={label}
				className={cn(
					MENU_PANEL_CLASS,
					"max-h-[min(22rem,var(--radix-popover-content-available-height))] w-[300px] max-w-[calc(100vw-24px)] overflow-y-auto p-0",
				)}
				onOpenAutoFocus={(event) => {
					event.preventDefault();
					panelRef.current?.focus();
				}}
				ref={panelRef}
				side="top"
			>
				<div className="flex flex-col gap-1 px-3.5 pt-3 pb-2.5">
					<span
						className={cn(
							"flex items-center gap-1.5 font-medium text-[12px]",
							tint,
						)}
					>
						<Goal aria-hidden className="size-3.5 shrink-0" />
						{label}
					</span>
					<p
						className="whitespace-pre-wrap break-words text-[13px] text-foreground/90 leading-snug"
						id={objectiveId}
					>
						{objective}
					</p>
				</div>
				{(canPause || canResume || canClear) && (
					<div className="sticky bottom-0 border-border/80 border-t bg-popover p-1.5">
						{canPause && action(t({ message: "Pause" }), onPause)}
						{canResume && action(t({ message: "Resume" }), onResume)}
						{canClear &&
							action(
								complete
									? t({ message: "Dismiss" })
									: t({ message: "Clear", context: "remove the goal" }),
								onClear,
							)}
					</div>
				)}
			</PopoverContent>
		</Popover>
	);
}
