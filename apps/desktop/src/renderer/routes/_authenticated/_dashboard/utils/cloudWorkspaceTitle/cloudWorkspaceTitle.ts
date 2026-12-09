import { CLOUD_WORKSPACE_FALLBACK_NAME } from "@superset/shared/cloud-workspace-status";
import { deriveWorkspaceTitleFromPrompt } from "@superset/shared/workspace-launch";

export function cloudWorkspaceTitle(row: {
	name: string;
	prompt?: string | null;
}): string {
	return row.name === CLOUD_WORKSPACE_FALLBACK_NAME && row.prompt
		? deriveWorkspaceTitleFromPrompt(row.prompt)
		: row.name;
}
