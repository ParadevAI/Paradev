import { Trans, useLingui } from "@lingui/react/macro";
import {
	WORKSPACE_STATE_LABELS,
	WORKSPACE_STATES,
	type WorkspaceState,
} from "@/lib/workspace-states";

interface StatusBarProps {
	states: WorkspaceState[];
	isPaused: boolean;
	onTogglePaused: () => void;
}

export function StatusBar({
	states,
	isPaused,
	onTogglePaused,
}: StatusBarProps) {
	const { t } = useLingui();

	return (
		<div className="mx-auto flex max-w-7xl items-center gap-x-6 gap-y-2 px-6 py-3 font-mono text-muted-foreground text-xs sm:px-8 lg:flex-wrap">
			<p>
				<Trans>Each row is one agent in its own workspace</Trans>
			</p>
			<div className="ml-auto flex shrink-0 items-center gap-6 whitespace-nowrap">
				<dl className="hidden items-center gap-6 tabular-nums lg:flex">
					{WORKSPACE_STATES.map((state) => (
						<div key={state} className="flex gap-2">
							<dt>{t(WORKSPACE_STATE_LABELS[state])}</dt>
							<dd className="w-[1ch] text-foreground">
								{states.filter((current) => current === state).length}
							</dd>
						</div>
					))}
				</dl>
				<button
					type="button"
					onClick={onTogglePaused}
					className="-m-2 grid justify-items-end p-2 text-foreground underline decoration-border underline-offset-4 transition-colors hover:decoration-foreground motion-reduce:hidden"
				>
					{/* Both labels share one cell, so a click never moves the page. */}
					<span className={`[grid-area:1/1] ${isPaused ? "invisible" : ""}`}>
						<Trans>Pause</Trans>
					</span>
					<span className={`[grid-area:1/1] ${isPaused ? "" : "invisible"}`}>
						<Trans>Resume</Trans>
					</span>
				</button>
			</div>
		</div>
	);
}
