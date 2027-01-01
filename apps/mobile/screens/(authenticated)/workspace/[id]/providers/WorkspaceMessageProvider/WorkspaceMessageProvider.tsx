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
import { getHostServiceClientByUrl } from "@/lib/host-service/client";
import { useWorkspaceHostUrl } from "../../hooks/useWorkspaceHostUrl";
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
	const { workspace } = useWorkspaceHost(workspaceId);
	const { hostUrl, isResolving } = useWorkspaceHostUrl(workspaceId);
	const { owner, repo: name } = useWorkspaceRepo(workspaceId);
	const worktreePath = workspace?.worktreePath || null;
	const hostStatus =
		hostUrl !== null
			? worktreePath !== null
				? "ready"
				: "pending"
			: isResolving
				? "pending"
				: "failed";

	const value = useMemo<MessageWorkspace>(
		() => ({
			workspaceId,
			inSheet,
			isFocused,
			repo: owner && name ? { owner, name } : null,
			hostStatus,
			loadImage: async (url) => {
				const source = workspaceImageSource(url, worktreePath);
				if (!hostUrl || !source)
					throw new Error("Not an image that the host can read");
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
			},
			locateFile: async (path) =>
				hostUrl
					? locatePath(path, workspaceFileHost(hostUrl, workspaceId))
					: null,
		}),
		[
			queryClient,
			workspaceId,
			inSheet,
			isFocused,
			owner,
			name,
			hostStatus,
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
