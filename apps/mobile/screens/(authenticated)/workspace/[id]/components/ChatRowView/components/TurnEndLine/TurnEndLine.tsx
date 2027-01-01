import { useLingui } from "@lingui/react/macro";
import { SystemLine } from "../../../SystemLine";

export function TurnEndLine({
	durationMs,
	stopped,
}: {
	durationMs: number;
	stopped: boolean;
}) {
	const { t } = useLingui();
	const seconds = Math.floor(durationMs / 1000);
	return (
		<SystemLine>
			{stopped
				? seconds < 60
					? t`You stopped after ${seconds}s`
					: t`You stopped after ${Math.floor(seconds / 60)}m ${seconds % 60}s`
				: seconds < 60
					? t`Worked for ${seconds}s`
					: t`Worked for ${Math.floor(seconds / 60)}m ${seconds % 60}s`}
		</SystemLine>
	);
}
