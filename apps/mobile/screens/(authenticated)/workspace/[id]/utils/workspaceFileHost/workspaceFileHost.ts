import { getHostServiceClientByUrl } from "@/lib/host-service/client";
import type { FileLocator } from "../locateWorkspaceFile";

interface ReadResult {
	content: string;
	exceededLimit: boolean;
}

export interface FileHost extends FileLocator {
	readText: (absolutePath: string, maxBytes: number) => Promise<ReadResult>;
	readBase64: (absolutePath: string, maxBytes: number) => Promise<ReadResult>;
}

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
