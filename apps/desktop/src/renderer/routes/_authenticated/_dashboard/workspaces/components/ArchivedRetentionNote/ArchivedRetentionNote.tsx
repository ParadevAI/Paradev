import { useArchivedWorkspaceRetention } from "renderer/hooks/host-service/useArchivedWorkspaceRetention";
import { useHostUrl } from "renderer/hooks/host-service/useHostTargetUrl";
import type { AccessibleV2Workspace } from "renderer/routes/_authenticated/_dashboard/workspaces/hooks/useAccessibleWorkspaces";
import { ArchivedRetentionText } from "./components/ArchivedRetentionText";

interface ArchivedRetentionNoteProps {
	workspaces: AccessibleV2Workspace[];
	className?: string;
}

export function ArchivedRetentionNote({
	workspaces,
	className,
}: ArchivedRetentionNoteProps) {
	const { hours, overrides } = useArchivedWorkspaceRetention(useHostUrl(null));
	return (
		<ArchivedRetentionText
			workspaces={workspaces}
			retentionHours={hours}
			overrides={overrides}
			className={className}
		/>
	);
}
