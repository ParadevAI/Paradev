import { createFileRoute } from "@tanstack/react-router";
import { Redirect } from "renderer/components/Redirect";
import { useCloudWorkspacesEnabled } from "renderer/hooks/useCloudWorkspacesEnabled";
import { CloudWorkspaceRecordScreen } from "./components/CloudWorkspaceRecordScreen";

export const Route = createFileRoute(
	"/_authenticated/_dashboard/cloud-workspaces/$workspaceId/",
)({
	component: CloudWorkspaceRecordPage,
});

function CloudWorkspaceRecordPage() {
	const { workspaceId } = Route.useParams();
	const isEnabled = useCloudWorkspacesEnabled();
	if (isEnabled === undefined) return null;
	if (!isEnabled) return <Redirect to="/workspaces" />;
	return <CloudWorkspaceRecordScreen workspaceId={workspaceId} />;
}
