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
		onSuccess: async (
			{ ticket, initialLaunch, skippedChats: _skippedChats, ...row },
			{ organizationId, environmentId },
		) => {
			if (initialLaunch) {
				setPendingLaunchSurface(collections, row.id, initialLaunch.surface);
			}
			if (ticket && hasOrAwaitsHostServiceSecret(ticket.url)) {
				setHostServiceSecret(ticket.url, ticket.token);
				reconnectEventBusIfDown(ticket.url);
			}
			// A read sent before the insert can answer after this one.
			const listInput = { organizationId };
			await Promise.all([
				utils.cloudWorkspace.list.cancel(listInput),
				utils.cloudWorkspace.repositories.cancel(listInput),
			]);
			utils.cloudWorkspace.list.setData(listInput, (rows) => [
				row,
				...(rows ?? []).filter((candidate) => candidate.id !== row.id),
			]);
			const environment = utils.environment.list
				.getData(listInput)
				?.find((candidate) => candidate.id === environmentId);
			const primary = environment?.repositories.find(
				(repository) => repository.id === environment.primaryRepositoryId,
			);
			if (primary) {
				utils.cloudWorkspace.repositories.setData(listInput, (rows) => [
					...(rows ?? []).filter(
						(candidate) => candidate.cloudWorkspaceId !== row.id,
					),
					{
						cloudWorkspaceId: row.id,
						repositoryId: primary.id,
						fullName: primary.fullName,
						path: primary.name,
						primary: true,
					},
				]);
			}
		},
		onSettled: (_created, _error, { organizationId }) =>
			Promise.all([
				utils.cloudWorkspace.list.invalidate({ organizationId }),
				utils.cloudWorkspace.repositories.invalidate({ organizationId }),
			]),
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
