import { FEATURE_FLAGS } from "@superset/shared/constants";
import { useFeatureFlagEnabled } from "posthog-js/react";
import { useMemo } from "react";
import { useActiveOrganizationId } from "renderer/hooks/useActiveOrganizationId";
import { cloudTrpc } from "renderer/lib/cloud-trpc";

export interface DevWorkspaceCreator {
	devId: string;
	/** The chat the Dev was working in. Null when that chat is gone. */
	chatId: string | null;
}

/**
 * The Dev that created a workspace with the person's access, or null.
 * `useDevWorkspaceUpdates` loads the list again when it changes.
 */
export function useDevWorkspaceCreator(
	workspaceId: string,
): DevWorkspaceCreator | null {
	const enabled = useFeatureFlagEnabled(FEATURE_FLAGS.CHANNELS) === true;
	const organizationId = useActiveOrganizationId();
	const { data } = cloudTrpc.chats.devWorkspaces.useQuery(
		{ organizationId: organizationId ?? "" },
		{
			enabled: enabled && !!organizationId,
			staleTime: Number.POSITIVE_INFINITY,
		},
	);
	const creators = useMemo(
		() =>
			new Map(
				data?.map((row) => [
					row.workspaceId,
					{ devId: row.devId, chatId: row.chatId },
				]),
			),
		[data],
	);
	return creators.get(workspaceId) ?? null;
}
