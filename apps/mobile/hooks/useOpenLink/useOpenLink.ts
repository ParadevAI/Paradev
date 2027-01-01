import { useRouter } from "expo-router";
import { useCallback } from "react";
import { env } from "@/lib/env";
import { openUrl } from "@/lib/open-url";
import { type LinkRepo, linkDestination } from "./utils/linkDestination";

/**
 * File and pull request links only open in-app with a workspace: its host is
 * what answers for them. `repo` limits which pull requests do: null when the
 * workspace's repository is not known, absent to take any. `inSheet` closes the
 * sheet the link is in, which a full screen cannot open over.
 */
export function useOpenLink({
	workspaceId,
	repo,
	inSheet = false,
}: {
	workspaceId?: string;
	repo?: LinkRepo | null;
	inSheet?: boolean;
} = {}): (url: string) => void {
	const router = useRouter();

	return useCallback(
		(url: string) => {
			const destination = linkDestination(url, {
				webUrl: env.EXPO_PUBLIC_WEB_URL,
				workspaceId,
				repo,
			});
			const open = inSheet ? router.replace : router.push;
			switch (destination.to) {
				case "page":
					open({
						pathname: "/(authenticated)/pages/[slug]/preview",
						params: { slug: destination.slug },
					});
					return;
				case "workspace": {
					const { sessionId } = destination;
					const href = {
						pathname: "/workspace/[id]" as const,
						params: {
							id: destination.workspaceId,
							...(sessionId ? { tab: sessionId } : {}),
						},
					};
					if (sessionId && destination.workspaceId === workspaceId)
						router.dismissTo(href);
					else open(href);
					return;
				}
				case "pull-request":
					open({
						pathname: "/workspace/[id]/pull-request/[pullRequestId]",
						params: {
							id: destination.workspaceId,
							pullRequestId: String(destination.pullNumber),
							owner: destination.owner,
							repo: destination.repo,
						},
					});
					return;
				case "file":
					open({
						pathname: "/workspace/[id]/file",
						params: {
							id: destination.workspaceId,
							path: destination.path,
							...(destination.line ? { line: String(destination.line) } : {}),
						},
					});
					return;
				case "browser":
					openUrl(destination.url);
			}
		},
		[router, workspaceId, repo, inSheet],
	);
}
