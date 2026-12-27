import { useLingui } from "@lingui/react/macro";
import { Shimmer } from "@superset/ui/ai-elements/shimmer";
import { cn } from "@superset/ui/utils";
import { ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";

const CLOCK_SWEEP_SECONDS = 1;
const PAUSE_BETWEEN_STEPS_SECONDS = 5;

function secondsBetween(startMs: number, endMs: number) {
	return Math.max(0, Math.floor((endMs - startMs) / 1000));
}

/**
 * The turn's one live line, at the end of the turn: it sweeps while the agent works
 * and stays afterwards as "Worked for 8s", so a finished turn still says what
 * it cost. It stops while the turn waits on the user or only on background
 * work. While the agent shows nothing, it says for how long the agent has been
 * thinking. `onToggle` hangs the turn's work off it.
 */
export function WorkingFor({
	background = false,
	completedAtMs,
	expanded,
	label: labelOverride,
	onToggle,
	startedAtMs,
	stopped = false,
	thinkingSinceMs,
	inputState,
}: {
	startedAtMs: number;
	completedAtMs?: number | undefined;
	expanded?: boolean | undefined;
	label?: string;
	onToggle?: (() => void) | undefined;
	inputState?: "requested" | "waiting" | undefined;
	stopped?: boolean | undefined;
	background?: boolean | undefined;
	thinkingSinceMs?: number | undefined;
}) {
	const { t } = useLingui();
	const running = completedAtMs === undefined;
	const waiting = inputState === "waiting";
	const ticking = running && !waiting && !background;
	const [nowMs, setNowMs] = useState(() => Date.now());

	useEffect(() => {
		if (!ticking) return;
		setNowMs(Date.now());
		const timer = setInterval(() => setNowMs(Date.now()), 1000);
		return () => clearInterval(timer);
	}, [ticking]);

	const seconds = secondsBetween(startedAtMs, completedAtMs ?? nowMs);
	if (!running && seconds === 0 && !onToggle) return null;

	const thinkingSeconds =
		ticking && thinkingSinceMs !== undefined
			? secondsBetween(thinkingSinceMs, nowMs)
			: undefined;
	const nothingShownYet =
		thinkingSinceMs !== undefined && thinkingSinceMs <= startedAtMs;
	const thinkingLabel =
		thinkingSeconds === undefined ||
		(!nothingShownYet && thinkingSeconds < PAUSE_BETWEEN_STEPS_SECONDS)
			? undefined
			: thinkingSeconds < 60
				? t`Thinking for ${thinkingSeconds}s`
				: t`Thinking for ${Math.floor(thinkingSeconds / 60)}m ${thinkingSeconds % 60}s`;

	const workLabel = waiting
		? t({ message: "Waiting for your input" })
		: background
			? t({ message: "Waiting on background work" })
			: stopped && !running
				? seconds < 60
					? t`You stopped after ${seconds}s`
					: t`You stopped after ${Math.floor(seconds / 60)}m ${seconds % 60}s`
				: seconds < 60
					? running
						? t`Working for ${seconds}s`
						: t`Worked for ${seconds}s`
					: running
						? t`Working for ${Math.floor(seconds / 60)}m ${seconds % 60}s`
						: t`Worked for ${Math.floor(seconds / 60)}m ${seconds % 60}s`;

	const turnLabel =
		thinkingLabel === undefined
			? workLabel
			: nothingShownYet
				? thinkingLabel
				: `${workLabel} · ${thinkingLabel}`;

	const requested =
		inputState === "requested" ? t({ message: "Input requested" }) : undefined;
	const label =
		labelOverride ?? (requested ? `${requested} · ${turnLabel}` : turnLabel);

	const content = (
		<>
			{ticking ? (
				<Shimmer
					className="min-w-0 truncate"
					duration={CLOCK_SWEEP_SECONDS}
					variant="text"
				>
					{label}
				</Shimmer>
			) : (
				<span className="min-w-0 truncate">{label}</span>
			)}
			{onToggle && (
				<ChevronRight
					className={cn(
						"size-3.5 shrink-0 text-foreground/45 transition-transform",
						expanded && "rotate-90",
					)}
				/>
			)}
		</>
	);

	return (
		<div className="flex min-w-0 items-center gap-1.5 py-1 font-sans text-foreground/50 text-sm">
			<output className="sr-only">
				{requested ??
					(background ? t({ message: "Waiting on background work" }) : "")}
			</output>
			{onToggle ? (
				<button
					className="flex min-w-0 items-center gap-1.5 transition-colors duration-200 hover:text-foreground/80"
					onClick={onToggle}
					type="button"
				>
					{content}
				</button>
			) : (
				content
			)}
		</div>
	);
}
