import { useQueries } from "@tanstack/react-query";
import { useOrgHosts } from "@/hooks/useOrgHosts";
import { workspaceStateQuery } from "../../../../utils/workspaceStateQuery";

const FAILED_RECHECK_MS = 30_000;

/** True when a host answers that it deleted the workspace. No answer, or a failed one, is not a deletion. */
export function useWorkspaceDeleted(workspaceId: string): boolean {
	const { hosts } = useOrgHosts();
	const answers = useQueries({
		queries: hosts
			.filter((host) => host.isOnline)
			.map((host) => workspaceStateQuery(host, workspaceId, FAILED_RECHECK_MS)),
	});
	return answers.some((answer) => answer.data === "deleted");
}
