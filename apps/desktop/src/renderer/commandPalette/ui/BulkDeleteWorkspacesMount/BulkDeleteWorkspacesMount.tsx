import { BulkDeleteWorkspacesDialog } from "renderer/routes/_authenticated/_dashboard/components/BulkDeleteWorkspacesDialog";
import { useBulkDeleteWorkspacesIntent } from "renderer/routes/_authenticated/_dashboard/stores/bulkDeleteWorkspacesIntent";

/** Mounted at the dashboard so a run outlives the rows it deletes. */
export function BulkDeleteWorkspacesMount() {
	const requestId = useBulkDeleteWorkspacesIntent((s) => s.requestId);
	const targets = useBulkDeleteWorkspacesIntent((s) => s.targets);

	if (targets.length === 0) return null;
	return (
		<BulkDeleteWorkspacesDialog
			key={requestId}
			requestId={requestId}
			workspaces={targets}
		/>
	);
}
