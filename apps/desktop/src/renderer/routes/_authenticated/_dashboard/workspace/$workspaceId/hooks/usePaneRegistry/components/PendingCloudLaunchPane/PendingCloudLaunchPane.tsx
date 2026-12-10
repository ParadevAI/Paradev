import type { RendererContext } from "@superset/panes";
import type {
	PaneViewerData,
	PendingCloudLaunchPaneData,
} from "../../../../types";
import { PendingCloudTerminal } from "./components/PendingCloudTerminal";
import { usePendingCloudLaunch } from "./hooks/usePendingCloudLaunch";

export function PendingCloudLaunchPane({
	ctx,
	workspaceId,
}: {
	ctx: RendererContext<PaneViewerData>;
	workspaceId: string;
}) {
	const failure = usePendingCloudLaunch({ ctx, workspaceId });
	return (
		<PendingCloudTerminal
			data={ctx.pane.data as PendingCloudLaunchPaneData}
			workspaceId={workspaceId}
			failure={failure}
		/>
	);
}
