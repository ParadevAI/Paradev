import { useQuery } from "@tanstack/react-query";
import { useWorkspaceHost } from "@/hooks/useWorkspaceHost";
import { getHostServiceClientByUrl } from "@/lib/host-service/client";
import type { ChangesetSource } from "../../../hooks/useWorkspaceChangeset";
import { useWorkspaceHostUrl } from "../../../hooks/useWorkspaceHostUrl";
import {
	type HostReadStatus,
	hostReadStatus,
} from "../../../utils/hostReadStatus";
import { workspaceFileHost } from "../../../utils/workspaceFileHost";
import { pathInWorktree } from "./utils/pathInWorktree";
import {
	readWorkspaceFile,
	type WorkspaceFile,
} from "./utils/readWorkspaceFile";

/** A changed file as its diff's new side, or with no `source` any file as it is on disk. */
export function useWorkspaceFile({
	workspaceId,
	path,
	source,
}: {
	workspaceId: string | null;
	path: string;
	source: ChangesetSource | undefined;
}): {
	status: HostReadStatus;
	retry: () => Promise<unknown>;
	file: WorkspaceFile | undefined;
	/** The file that was found, which a shortened `path` does not name in full. */
	foundPath: string;
} {
	const { workspace } = useWorkspaceHost(workspaceId);
	const { hostUrl, isResolving, retryHost } = useWorkspaceHostUrl(workspaceId);

	const query = useQuery({
		// Distinct from the files-changed screen's diff-row cache: same procedure,
		// different cached shape (raw file pair vs computed rows).
		queryKey: [
			"workspace-file-contents",
			workspaceId,
			source ?? "worktree",
			path,
		] as const,
		enabled: hostUrl !== null && workspaceId !== null && path !== "",
		staleTime: 15_000,
		retry: 1,
		networkMode: "always" as const,
		queryFn: async (): Promise<WorkspaceFile> => {
			if (!hostUrl || !workspaceId) throw new Error("no host");
			if (!source)
				return readWorkspaceFile(path, workspaceFileHost(hostUrl, workspaceId));
			const diff = await getHostServiceClientByUrl(hostUrl).git.getDiff.query({
				workspaceId,
				path,
				category: source,
			});
			return { kind: "text", path, contents: diff.newFile.contents };
		},
	});

	const file = query.data;
	return {
		status: hostReadStatus({
			hostUrl,
			isResolving,
			hasData: file !== undefined,
			hasFailed: query.errorUpdatedAt > 0,
		}),
		retry: hostUrl === null ? retryHost : query.refetch,
		file,
		foundPath:
			file && file.kind !== "missing"
				? pathInWorktree(file.path, workspace?.worktreePath ?? null)
				: path,
	};
}
