import { useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { Button } from "@superset/ui/button";
import { useState } from "react";
import { useSandboxAccess } from "renderer/routes/_authenticated/providers/SandboxAccessProvider";
import { CloudUsageBanner } from "../CloudUsageBanner";

export function CloudWorkspaceNotStartedBanner({ error }: { error: unknown }) {
	const { t } = useLingui();
	const { wakeOpenWorkspace } = useSandboxAccess();
	const [retrying, setRetrying] = useState(false);
	const retry = () => {
		setRetrying(true);
		wakeOpenWorkspace()
			.catch(() => {})
			.finally(() => setRetrying(false));
	};
	return (
		<CloudUsageBanner
			tone="destructive"
			message={errorMessage(error)}
			actions={
				<Button size="sm" variant="ghost" disabled={retrying} onClick={retry}>
					{retrying
						? t({ message: "Trying again…" })
						: t({ message: "Try again" })}
				</Button>
			}
		/>
	);
}
