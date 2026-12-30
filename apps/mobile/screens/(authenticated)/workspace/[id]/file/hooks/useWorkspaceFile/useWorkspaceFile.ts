import { useQuery } from "@tanstack/react-query";
import { useWorkspaceHost } from "@/hooks/useWorkspaceHost";
import {
	getHostServiceClientByUrl,
	hostServiceUrl,
} from "@/lib/host-service/client";
import type { ChangesetSource } from "../../../hooks/useWorkspaceChangeset";
import {
	type FileHost,
	readWorkspaceFile,
	type WorkspaceFile,
} from "./utils/readWorkspaceFile";

function fileHost(hostUrl: string, workspaceId: string): FileHost {
	const { filesystem } = getHostServiceClientByUrl(hostUrl);
	return {
		stat: (path) => filesystem.statPath.mutate({ workspaceId, path }),
		resolveFile: (reference) =>
			filesystem.resolveFileReference.query({ workspaceId, reference }),
		readText: (absolutePath, maxBytes) =>
			filesystem.readFile.query({
				workspaceId,
				absolutePath,
				maxBytes,
				encoding: "utf-8",
			}),
		readBase64: (absolutePath, maxBytes) =>
			filesystem.readFile.query({ workspaceId, absolutePath, maxBytes }),
	};
}

/** A changed file as its diff's new side, or with no `source` any file as it is on disk. */
export function useWorkspaceFile({
	workspaceId,
	path,
	source,
}: {
	workspaceId: string | null;
	path: string;
	source: ChangesetSource | undefined;
}) {
	const { workspace, host, isResolving } = useWorkspaceHost(workspaceId);
	const hostUrl =
		host?.isOnline === true
			? hostServiceUrl(host.organizationId, host.machineId)
			: null;
	const worktreePath = workspace?.worktreePath ?? "";

	const query = useQuery({
		// Distinct from the files-changed screen's diff-row cache: same procedure,
		// different cached shape (raw file pair vs computed rows).
		queryKey: [
			"workspace-file-contents",
			workspaceId,
			source ?? "worktree",
			path,
		] as const,
		enabled: hostUrl !== null && workspace !== null && path !== "",
		staleTime: 15_000,
		retry: 1,
		networkMode: "always" as const,
		queryFn: async (): Promise<WorkspaceFile> => {
			if (!hostUrl || !workspaceId) throw new Error("no host");
			if (!source)
				return readWorkspaceFile(path, {
					host: fileHost(hostUrl, workspaceId),
					worktreePath,
				});
			const diff = await getHostServiceClientByUrl(hostUrl).git.getDiff.query({
				workspaceId,
				path,
				category: source,
			});
			return { kind: "text", path, contents: diff.newFile.contents };
		},
	});

	return {
		file: query.data,
		isError: query.isError,
		isUnreachable: query.isPending && !workspace && !isResolving,
	};
}
