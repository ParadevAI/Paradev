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
		<div className="mx-auto flex max-w-7xl items-center justify-between gap-6 px-6 py-3 font-mono text-muted-foreground text-xs sm:px-8">
			<p>
				<Trans>Each row is one agent in its own workspace</Trans>
			</p>
			<div className="flex items-center gap-6">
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
					className="-m-2 p-2 text-foreground underline decoration-border underline-offset-4 transition-colors hover:decoration-foreground motion-reduce:hidden"
				>
					{isPaused ? <Trans>Resume</Trans> : <Trans>Pause</Trans>}
				</button>
			</div>
		</div>
	);
}
