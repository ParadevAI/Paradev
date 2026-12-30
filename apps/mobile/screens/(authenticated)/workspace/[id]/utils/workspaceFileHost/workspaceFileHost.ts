import { getHostServiceClientByUrl } from "@/lib/host-service/client";
import type { FileHost } from "../../file/hooks/useWorkspaceFile/utils/readWorkspaceFile";

export function workspaceFileHost(
	hostUrl: string,
	workspaceId: string,
): FileHost {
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
