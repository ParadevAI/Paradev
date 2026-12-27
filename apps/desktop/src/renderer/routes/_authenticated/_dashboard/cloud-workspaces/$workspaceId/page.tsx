import { createFileRoute } from "@tanstack/react-router";
import { CloudWorkspaceRecordScreen } from "./components/CloudWorkspaceRecordScreen";

export const Route = createFileRoute(
	"/_authenticated/_dashboard/cloud-workspaces/$workspaceId/",
)({
	component: CloudWorkspaceRecordPage,
});

function CloudWorkspaceRecordPage() {
	const { workspaceId } = Route.useParams();
	return <CloudWorkspaceRecordScreen workspaceId={workspaceId} />;
}
