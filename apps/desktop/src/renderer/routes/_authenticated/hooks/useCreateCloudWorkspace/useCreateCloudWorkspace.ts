import { supportsCloudAgentChat } from "@superset/shared/cloud-agent-launch";
import type { RouterInputs } from "@superset/trpc";
import { reconnectEventBusIfDown } from "@superset/workspace-client";
import { useCallback } from "react";
import { useResolveAcpChatEnabled } from "renderer/hooks/useAcpChatEnabled";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import {
	holdForHostServiceSecret,
	setHostServiceSecret,
} from "renderer/lib/host-service-auth";
import { useCollections } from "renderer/routes/_authenticated/providers/CollectionsProvider";
import { cloudHostUrl } from "renderer/routes/_authenticated/utils/sandboxAccess";
import {
	type PendingCloudLaunchContext,
	seedPendingCloudLaunch,
} from "renderer/stores/workspace-creates/pendingCloudLaunch";
import { withCreatedCloudWorkspace } from "./utils/withCreatedCloudWorkspace";

export type CreateCloudWorkspaceInput = Omit<
	RouterInputs["cloudWorkspace"]["create"],
	"agentTerminalId" | "id"
>;

/** `onStarted` fires once the workspace can be opened; the returned promise settles with the create. */
export function useCreateCloudWorkspace() {
	const collections = useCollections();
	const utils = cloudTrpc.useUtils();
	const resolveAcpChatEnabled = useResolveAcpChatEnabled();
	const mutation = cloudTrpc.cloudWorkspace.create.useMutation({
		// Runs before the create stops pending, so its row never leaves the list.
		onSuccess: async ({ ticket, ...created }, { organizationId }) => {
			setHostServiceSecret(ticket.url, ticket.token);
			reconnectEventBusIfDown(ticket.url);
			// Cancelled first so a fetch from before the create can't land on top.
			const listInput = { organizationId };
			await utils.cloudWorkspace.list.cancel(listInput);
			utils.cloudWorkspace.list.setData(listInput, (rows) =>
				withCreatedCloudWorkspace(rows, created),
			);
			void utils.cloudWorkspace.list.invalidate(listInput);
		},
	});
	const { mutateAsync } = mutation;

	const create = useCallback(
		async (
			input: CreateCloudWorkspaceInput,
			launchContext: PendingCloudLaunchContext = {},
			onStarted?: (workspaceId: string) => void,
		) => {
			const id = crypto.randomUUID();
			const { origin } = await utils.cloudWorkspace.gateOrigin.ensureData();
			const agentTerminalId = input.agent ? crypto.randomUUID() : undefined;
			if (input.agent) {
				const chat =
					supportsCloudAgentChat(input.agent) &&
					(await resolveAcpChatEnabled());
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
			holdForHostServiceSecret(cloudHostUrl(origin, id), created);
			onStarted?.(id);
			try {
				return await created;
			} catch (error) {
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
