import { locatePath } from "@superset/shared/file-links";
import { getFileExtension } from "@superset/shared/media-files";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigation } from "expo-router";
import { type ReactNode, useMemo } from "react";
import {
	type MessageWorkspace,
	MessageWorkspaceProvider,
} from "@/components/ai-elements/message-workspace";
import { useWorkspaceHost } from "@/hooks/useWorkspaceHost";
import { workspaceImageSource } from "@/lib/file-links";
import {
	getHostServiceClientByUrl,
	hostServiceUrl,
} from "@/lib/host-service/client";
import { useWorkspaceRepo } from "../../hooks/useWorkspaceRepo";
import { workspaceFileHost } from "../../utils/workspaceFileHost";
import { imageUri } from "./utils/imageUri";

const IMAGE_FRESH_MS = 60_000;

/** Gives the replies below it their workspace. One per screen: each message asking for its own host would poll it. */
export function WorkspaceMessageProvider({
	workspaceId,
	inSheet = false,
	children,
}: {
	workspaceId: string;
	inSheet?: boolean;
	children: ReactNode;
}) {
	const queryClient = useQueryClient();
	const { isFocused } = useNavigation();
	const { workspace, host } = useWorkspaceHost(workspaceId);
	const { owner, repo: name } = useWorkspaceRepo(workspaceId);
	const worktreePath = workspace?.worktreePath || null;
	const hostUrl =
		host?.isOnline && worktreePath
			? hostServiceUrl(host.organizationId, host.machineId)
			: null;

	const value = useMemo<MessageWorkspace>(
		() => ({
			workspaceId,
			inSheet,
			isFocused,
			repo: owner && name ? { owner, name } : null,
			loadImage: hostUrl
				? async (url) => {
						const source = workspaceImageSource(url, worktreePath);
						if (!source) throw new Error("Not an image in the workspace");
						return queryClient.fetchQuery({
							queryKey: ["message-image", hostUrl, workspaceId, source],
							staleTime: IMAGE_FRESH_MS,
							retry: false,
							networkMode: "always",
							queryFn: async () => {
								const data = await getHostServiceClientByUrl(
									hostUrl,
								).filesystem.readChatImage.query({ workspaceId, source });
								if (!data) throw new Error("The host has no such image");
								return imageUri(
									data,
									getFileExtension(source.replace(/[?#].*$/, "")),
								);
							},
						});
					}
				: null,
			hasFile: hostUrl
				? async (path) =>
						(await locatePath(
							path,
							workspaceFileHost(hostUrl, workspaceId),
						)) !== null
				: null,
		}),
		[
			queryClient,
			workspaceId,
			inSheet,
			isFocused,
			owner,
			name,
			hostUrl,
			worktreePath,
		],
	);
	return (
		<MessageWorkspaceProvider value={value}>
			{children}
		</MessageWorkspaceProvider>
	);
}
