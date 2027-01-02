import { useLingui } from "@lingui/react/macro";
import {
	WORKSPACE_STATE_LABELS,
	WORKSPACE_STATES,
	type WorkspaceState,
} from "@/lib/workspace-states";

interface StateLabelProps {
	state: WorkspaceState;
	pullRequest: number;
}

export function StateLabel({ state, pullRequest }: StateLabelProps) {
	const { t } = useLingui();

	return (
		<span className="grid whitespace-nowrap font-mono text-muted-foreground text-xs tabular-nums sm:order-last sm:justify-items-end">
			{/* Hidden labels keep the cell as wide as the longest one, so a new state never moves the row. */}
			{WORKSPACE_STATES.map((label) => (
				<span
					key={label}
					className={`[grid-area:1/1] ${label === state ? "" : "invisible"}`}
				>
					{t(WORKSPACE_STATE_LABELS[label])}
					{(label === "review" || label === "merged") && ` #${pullRequest}`}
				</span>
			))}
		</span>
	);
}
