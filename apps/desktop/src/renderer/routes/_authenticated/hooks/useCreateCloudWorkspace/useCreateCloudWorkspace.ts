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
	type CloudLaunch,
	type PendingCloudLaunchContext,
	resurfaceCloudLaunch,
	seedPendingCloudLaunch,
} from "renderer/stores/workspace-creates/pendingCloudLaunch";

export type CreateCloudWorkspaceInput = Omit<
	RouterInputs["cloudWorkspace"]["create"],
	"agentTerminalId" | "agentSessionId" | "id"
>;

export function useCreateCloudWorkspace() {
	const collections = useCollections();
	const utils = cloudTrpc.useUtils();
	const resolveAcpChatEnabled = useResolveAcpChatEnabled();
	const mutation = cloudTrpc.cloudWorkspace.create.useMutation({
		onSuccess: ({ ticket }) => {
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
			const agentSessionId = supportsCloudAgentChat(input.agent)
				? crypto.randomUUID()
				: undefined;
			const chat = !!agentSessionId && (await resolveAcpChatEnabled());
			const gate = chat
				? await utils.cloudWorkspace.gateOrigin.ensureData().catch(() => null)
				: null;
			const launch: CloudLaunch | null = input.agent
				? {
						agent: input.agent,
						surface: chat ? "chat" : "terminal",
						terminalId: agentTerminalId ?? null,
						sessionId: agentSessionId,
					}
				: null;
			seedPendingCloudLaunch({
				collections,
				workspaceId: id,
				launch,
				...launchContext,
			});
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
			const created = mutateAsync({
				...input,
				id,
				agentTerminalId,
				agentSessionId,
			});
			if (gate)
				holdForHostServiceSecret(cloudHostUrl(gate.origin, id), created);
			onStarted?.(id);
			try {
				const result = await created;
				const surface = result.initialLaunch?.surface;
				if (launch && surface && surface !== launch.surface) {
					resurfaceCloudLaunch({
						collections,
						workspaceId: id,
						launch: { ...launch, surface },
						...launchContext,
					});
				}
				return result;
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
