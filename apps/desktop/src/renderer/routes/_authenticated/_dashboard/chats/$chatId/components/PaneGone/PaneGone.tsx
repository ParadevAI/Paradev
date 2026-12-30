import { Trans } from "@lingui/react/macro";

/** In place of a task, a trigger or a message that somebody deleted. */
export function PaneGone() {
	return (
		<p className="px-6 pt-10 text-center text-muted-foreground text-sm">
			<Trans>This no longer exists.</Trans>
		</p>
	);
}
