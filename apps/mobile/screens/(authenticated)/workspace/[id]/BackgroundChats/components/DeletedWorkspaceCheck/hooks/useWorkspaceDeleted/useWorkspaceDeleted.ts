import { useQueries } from "@tanstack/react-query";
import { useOrgHosts } from "@/hooks/useOrgHosts";
import { workspaceStateQuery } from "../../../../utils/workspaceStateQuery";

const RECHECK = { failedMs: 30_000 };

/** True when a host answers that it deleted the workspace. No answer, or a failed one, is not a deletion. */
export function useWorkspaceDeleted(workspaceId: string): boolean {
	const { hosts } = useOrgHosts();
	const answers = useQueries({
		queries: hosts
			.filter((host) => host.isOnline)
			.map((host) => workspaceStateQuery(host, workspaceId, RECHECK)),
	});
	return answers.some((answer) => answer.data === "deleted");
}
