"use client";

import { cn } from "@superset/ui/utils";
import { useEffect, useRef, useState } from "react";
import { ANSWER_BUTTON_ID } from "../../../../../../constants";
import { OPENCODE_SESSION, PERMISSION_LINES } from "../../../../../../sessions";
import type { SessionState } from "../../../../../AgentState";
import { PrintLine } from "../../../../../PrintLine";
import { SessionLines } from "../../../../../SessionLines";
import { SessionPane } from "../SessionPane";

const TEST_RUN_MS = 1400;

type Step = "asking" | "running" | "passed" | "rejected";

const STATES: Record<Step, SessionState> = {
	asking: "blocked",
	running: "working",
	passed: "idle",
	rejected: "idle",
};

const CHOICES: { label: string; next: Step; id?: string }[] = [
	{ label: "Allow once", next: "running", id: ANSWER_BUTTON_ID },
	{ label: "Allow always", next: "running" },
	{ label: "Reject", next: "rejected" },
];

interface BlockedPaneProps {
	firstLine: number;
}

export function BlockedPane({ firstLine }: BlockedPaneProps) {
	const [step, setStep] = useState<Step>("asking");
	const resultRef = useRef<HTMLDivElement>(null);
	const promptLine = firstLine + OPENCODE_SESSION.lines.length;

	useEffect(() => {
		if (step !== "running") return;
		const timer = setTimeout(() => setStep("passed"), TEST_RUN_MS);
		return () => clearTimeout(timer);
	}, [step]);

	const answer = (next: Step) => {
		setStep(next);
		resultRef.current?.focus({ preventScroll: true });
	};

	return (
		<SessionPane
			session={{ ...OPENCODE_SESSION, state: STATES[step] }}
			firstLine={firstLine}
		>
			<div
				ref={resultRef}
				tabIndex={-1}
				aria-live="polite"
				className="mt-3 outline-none"
			>
				{step === "asking" ? (
					<>
						<SessionLines lines={PERMISSION_LINES} firstLine={promptLine} />
						<PrintLine
							line={promptLine + PERMISSION_LINES.length}
							className="flex gap-[1ch] pl-[1ch]"
						>
							{CHOICES.map(({ label, next, id }) => (
								<button
									key={label}
									id={id}
									type="button"
									onClick={() => answer(next)}
									className={cn(
										"relative px-[1ch] outline-none after:absolute after:inset-x-0 after:-inset-y-2 hover:bg-foreground hover:text-background focus-visible:bg-foreground focus-visible:text-background",
										id
											? "bg-(color:--tty-yellow) text-black"
											: "text-(color:--tty-dim)",
									)}
								>
									{label}
								</button>
							))}
							<span
								aria-hidden="true"
								className="ml-auto text-(color:--tty-dim) max-lg:hidden"
							>
								enter confirm
							</span>
						</PrintLine>
					</>
				) : (
					<div className="min-h-[3lh]">
						<span className="block">$ bun test src/export</span>
						<span className="block text-(color:--tty-dim)">
							{step === "passed" && "  4 pass, 0 fail"}
							{step === "rejected" && "  Rejected"}
						</span>
					</div>
				)}
			</div>
		</SessionPane>
	);
}
