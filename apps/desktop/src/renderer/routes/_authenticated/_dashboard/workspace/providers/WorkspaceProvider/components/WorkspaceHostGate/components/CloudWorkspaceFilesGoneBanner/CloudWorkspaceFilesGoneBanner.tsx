import { useLingui } from "@lingui/react/macro";
import { CloudUsageBanner } from "../CloudUsageBanner";

export function CloudWorkspaceFilesGoneBanner() {
	const { t } = useLingui();
	return (
		<CloudUsageBanner
			tone="destructive"
			message={t({
				message:
					"This workspace's files are no longer available, so it can't start again. Archive it to remove it.",
			})}
			actions={null}
		/>
	);
}
