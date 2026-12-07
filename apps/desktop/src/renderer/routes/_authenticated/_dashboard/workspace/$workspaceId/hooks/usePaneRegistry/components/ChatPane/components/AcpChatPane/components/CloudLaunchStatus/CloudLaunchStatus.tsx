import { Trans, useLingui } from "@lingui/react/macro";
import { useState } from "react";
import { provisioningSince } from "renderer/routes/_authenticated/_dashboard/utils/provisioningSince";
import {
	CLOUD_START_STUCK_AFTER_SECONDS,
	useElapsedAtLeast,
} from "renderer/routes/_authenticated/_dashboard/workspace/hooks/useElapsedSeconds";
import { WorkingFor } from "../../../../../ChatSession/components/Transcript/components/TurnGroupSection/components/WorkingFor";

export function CloudLaunchStatus({ workspaceId }: { workspaceId: string }) {
	const { t } = useLingui();
	const [since] = useState(() => provisioningSince(workspaceId));
	const slow = useElapsedAtLeast(since, CLOUD_START_STUCK_AFTER_SECONDS);
	return (
		<>
			<WorkingFor
				label={t({ message: "Starting cloud workspace" })}
				startedAtMs={since}
			/>
			{slow && (
				<p className="text-muted-foreground text-xs">
					<Trans>
						This is taking longer than usual. The sandbox may still be pulling
						its image. It keeps going whether this window is open or not.
					</Trans>
				</p>
			)}
		</>
	);
}
