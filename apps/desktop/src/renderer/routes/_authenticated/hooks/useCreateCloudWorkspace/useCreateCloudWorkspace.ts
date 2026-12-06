import { supportsCloudAgentChat } from "@superset/shared/cloud-agent-launch";
import type { RouterInputs } from "@superset/trpc";
import { reconnectEventBusIfDown } from "@superset/workspace-client";
import { useCallback } from "react";
import { useResolveAcpChatEnabled } from "renderer/hooks/useAcpChatEnabled";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import {
	hasOrAwaitsHostServiceSecret,
	holdForHostServiceSecret,
	setHostServiceSecret,
} from "renderer/lib/host-service-auth";
import { useCollections } from "renderer/routes/_authenticated/providers/CollectionsProvider";
import { cloudHostUrl } from "renderer/routes/_authenticated/utils/sandboxAccess";
import {
	type PendingCloudLaunchContext,
	seedPendingCloudLaunch,
	setPendingLaunchSurface,
} from "renderer/stores/workspace-creates/pendingCloudLaunch";

export type CreateCloudWorkspaceInput = Omit<
	RouterInputs["cloudWorkspace"]["create"],
	"agentTerminalId" | "id"
>;

export function useCreateCloudWorkspace() {
	const collections = useCollections();
	const utils = cloudTrpc.useUtils();
	const resolveAcpChatEnabled = useResolveAcpChatEnabled();
	const mutation = cloudTrpc.cloudWorkspace.create.useMutation({
		onSuccess: ({ id, ticket, initialLaunch }) => {
			if (initialLaunch) {
				setPendingLaunchSurface(collections, id, initialLaunch.surface);
			}
			if (ticket && hasOrAwaitsHostServiceSecret(ticket.url)) {
				setHostServiceSecret(ticket.url, ticket.token);
				reconnectEventBusIfDown(ticket.url);
			}
		},
		// Awaited before the create stops pending, so its row never leaves the list.
		onSettled: (_created, _error, { organizationId }) =>
			utils.cloudWorkspace.list.invalidate({ organizationId }),
	});
	const { mutateAsync } = mutation;

	const create = useCallback(
		async (
			input: CreateCloudWorkspaceInput,
			launchContext: PendingCloudLaunchContext = {},
			onStarted?: (workspaceId: string) => void,
		) => {
			const id = crypto.randomUUID();
			const agentTerminalId = input.agent ? crypto.randomUUID() : undefined;
			const chat =
				supportsCloudAgentChat(input.agent) && (await resolveAcpChatEnabled());
			const gate = chat
				? await utils.cloudWorkspace.gateOrigin.ensureData().catch(() => null)
				: null;
			if (input.agent) {
				seedPendingCloudLaunch({
					collections,
					workspaceId: id,
					launch: {
						agent: input.agent,
						surface: chat ? "chat" : "terminal",
						promptHash: null,
						terminalId: agentTerminalId ?? null,
					},
					...launchContext,
				});
			}
			const listInput = { organizationId: input.organizationId };
			const environment = utils.environment.list
				.getData(listInput)
				?.find(({ id }) => id === input.environmentId);
			const primary = environment?.repositories.find(
				({ id }) => id === environment.primaryRepositoryId,
			);
			if (primary) {
				utils.cloudWorkspace.repositories.setData(listInput, (rows) =>
					rows?.concat({
						cloudWorkspaceId: id,
						repositoryId: primary.id,
						fullName: primary.fullName,
						path: primary.name,
						primary: true,
					}),
				);
			}
			const created = mutateAsync({ ...input, id, agentTerminalId });
			if (gate)
				holdForHostServiceSecret(cloudHostUrl(gate.origin, id), created);
			onStarted?.(id);
			try {
				return await created;
			} catch (error) {
				const row = utils.cloudWorkspace.list
					.getData(listInput)
					?.find((candidate) => candidate.id === id);
				if (row) return { ...row, skippedChats: [] };
				if (collections.workspaceLocalState.has(id)) {
					collections.workspaceLocalState.delete(id);
				}
				throw error;
			}
		},
		[collections, mutateAsync, resolveAcpChatEnabled, utils],
	);

	return { create, isPending: mutation.isPending };
}
