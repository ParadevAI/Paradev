import { openUrl } from "@/lib/open-url";
import { useWorkspacePullRequests } from "../../../hooks/useWorkspacePullRequest";
import { PullRequestLinks } from "./components/PullRequestLinks";

export function WorkspacePullRequests({
	workspaceId,
}: {
	workspaceId: string | null;
}) {
	const pullRequests = useWorkspacePullRequests(workspaceId);

	return <PullRequestLinks pullRequests={pullRequests} onOpen={openUrl} />;
}
