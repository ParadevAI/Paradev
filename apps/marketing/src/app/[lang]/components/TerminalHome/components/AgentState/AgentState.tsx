const SPINNER_FRAMES = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];

export type SessionState = "idle" | "working" | "blocked";

interface AgentStateProps {
	state: SessionState;
	markOnly?: boolean;
}

export function AgentState({ state, markOnly }: AgentStateProps) {
	if (state === "working") {
		return (
			<span className="flex items-center gap-2 text-brand-light">
				<span
					aria-hidden="true"
					className="inline-block h-4 w-[1ch] overflow-hidden leading-4"
				>
					<span className="tty-spinner block">
						{SPINNER_FRAMES.map((frame) => (
							<span key={frame} className="block">
								{frame}
							</span>
						))}
					</span>
				</span>
				{!markOnly && "working"}
			</span>
		);
	}
	if (state === "blocked") {
		return markOnly ? (
			<span className="text-(color:--tty-yellow)">●</span>
		) : (
			<span className="block bg-(color:--tty-yellow) px-[1ch] py-0.5 text-black leading-4">
				blocked
			</span>
		);
	}
	return (
		<span className="text-(color:--tty-green)">{markOnly ? "●" : "idle"}</span>
	);
}
