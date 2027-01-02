import { msg } from "@lingui/core/macro";
import { i18n } from "@superset/i18n";
import { supportsCloudAgentChat } from "@superset/shared/cloud-agent-launch";
import { sandboxHostUrl } from "@superset/shared/sandbox/open";
import type { RouterOutputs } from "@superset/trpc";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { randomUUID } from "expo-crypto";
import { useNavigationContainerRef, useRouter } from "expo-router";
import { useCallback } from "react";
import type { PromptInputMessage } from "@/components/ai-elements/prompt-input";
import type { CloudWorkspaceRow } from "@/hooks/useCloudWorkspaces";
import {
	type CloudCreateRequest,
	getCloudWorkspacesQueryKey,
	usePendingCloudCreatesStore,
} from "@/hooks/useCloudWorkspaces";
import { gateOriginQuery } from "@/hooks/useSandboxAccess";
import { useSession } from "@/lib/auth/client";
import {
	billingRefusalKey,
	errorCopy,
	transportFailureKind,
} from "@/lib/errors";
import { posthog } from "@/lib/posthog";
import { holdSandboxHost, setSandboxTicket } from "@/lib/sandbox-access";
import { apiClient } from "@/lib/trpc/client";
import { userSettingsQuery } from "@/screens/(authenticated)/hooks/useAcpChatEnabled";
import { useCloudFailureAlert } from "@/screens/(authenticated)/hooks/useCloudFailureAlert";
import { useDraftKeys } from "@/screens/(authenticated)/hooks/useDraftKeys";
import { useAppReviewStore } from "@/screens/(authenticated)/stores/appReviewStore";
import { dropLaunch } from "@/screens/(authenticated)/workspace/[id]/WorkspaceScreen/utils/pendingLaunch";
import {
	afterFailedCreate,
	attemptCloudCreate,
} from "./utils/attemptCloudCreate";
import { isWorkspaceFocused } from "./utils/isWorkspaceFocused";
import { knownAcpChatEnabled } from "./utils/knownAcpChatEnabled";
import { provisioningRow } from "./utils/provisioningRow";

interface CreateCloudWorkspaceArgs extends CloudCreateRequest {
	message: PromptInputMessage;
	onCreated?: () => void;
	/** How the workspace opens: over the current screen, in its place, or not at all. */
	show?: "push" | "replace" | "background";
	/** Words the failure alert around the reason. */
	describeFailure?: (reason: string) => string;
	/** Where the create started, for analytics. */
	source?: CreateSource;
}

type CreateSource =
	| "mobile_composer"
	| "mobile_files_gone"
	| "mobile_environment_setup";
type GateOrigin = RouterOutputs["cloudWorkspace"]["gateOrigin"];

export function useCreateCloudWorkspace() {
	const router = useRouter();
	const queryClient = useQueryClient();
	const { data: session } = useSession();
	const organizationId = session?.session?.activeOrganizationId ?? null;
	const { home: homeDraftKey } = useDraftKeys();
	const alertFailure = useCloudFailureAlert();
	const navigation = useNavigationContainerRef();
	const captureFailure = useCallback(
		(
			error: unknown,
			branch: string | null,
			source: CreateSource = "mobile_composer",
		) =>
			posthog.capture("workspace_create_failed", {
				organization_id: organizationId,
				host_kind: "cloud",
				source,
				base_branch: branch,
				// Stable English, never the display copy.
				failure_kind: transportFailureKind(error) ?? "server",
			}),
		[organizationId],
	);

	return useMutation({
		mutationFn: async ({
			message,
			onCreated,
			source,
			show = "push",
			describeFailure,
			...request
		}: CreateCloudWorkspaceArgs): Promise<{ id: string } | null> => {
			const { name, branch, environmentId, agent, model, effort, mode, reuse } =
				request;
			if (!organizationId) throw new Error("No active organization");
			const prompt = message.text.trim();
			// Only with something to say: an empty prompt leaves it idle.
			const launchAgent = agent && prompt ? agent : undefined;
			const chat =
				supportsCloudAgentChat(launchAgent) &&
				knownAcpChatEnabled(queryClient, userSettingsQuery(session?.user.id));
			const key = getCloudWorkspacesQueryKey(organizationId);
			// Never in front of the create: without a known origin, this create is not held.
			const gate = queryClient.getQueryData<GateOrigin>(
				gateOriginQuery.queryKey,
			);
			if (!gate) void queryClient.prefetchQuery(gateOriginQuery);
			const result = await attemptCloudCreate({
				prompt,
				reuse,
				newId: randomUUID,
				open: ({ id, sessionId, terminalId }) => {
					const launch = chat
						? { sessionId, terminalId, prompt, startedAt: Date.now() }
						: null;
					const row = provisioningRow({
						id,
						organizationId,
						environmentId,
						name,
						branch,
						prompt: prompt || null,
					});
					usePendingCloudCreatesStore
						.getState()
						.put(id, { row, launch, failure: null });
					if (!reuse) {
						const href =
							`/(authenticated)/workspace/${id}${launch ? `?tab=${sessionId}` : ""}` as const;
						if (show === "replace") router.replace(href);
						else if (show === "push") router.push(href);
					}
					return launch;
				},
				create: ({ id, sessionId, terminalId }) => {
					const created = apiClient.cloudWorkspace.create
						.mutate({
							organizationId,
							environmentId,
							id,
							name,
							prompt: prompt || undefined,
							// Omitted when unresolved: the server falls back to the repo's
							// actual default branch, which the client must not guess.
							branch: branch ?? undefined,
							machineSize: request.machineSize ?? undefined,
							agent: launchAgent,
							model: launchAgent ? (model ?? undefined) : undefined,
							effort: launchAgent ? (effort ?? undefined) : undefined,
							mode: launchAgent && chat ? (mode ?? undefined) : undefined,
							agentTerminalId: chat ? terminalId : undefined,
							agentSessionId: chat ? sessionId : undefined,
							// Only with an agent to hand them to.
							...(launchAgent && request.attachmentFileIds.length > 0
								? { attachmentFileIds: request.attachmentFileIds }
								: {}),
						})
						.then((row) => {
							if (row.ticket)
								setSandboxTicket(row.ticket.url, row.ticket.token);
							return row;
						});
					if (gate)
						holdSandboxHost(id, sandboxHostUrl(gate.origin, id), created);
					return created;
				},
				recordedPrompt: (id) =>
					apiClient.cloudWorkspace.list
						.query({ organizationId })
						.then((rows) => {
							const row = rows.find((listed) => listed.id === id);
							return row && (row.prompt ?? null);
						}),
			});
			const { id } = result.ids;
			const launch = result.opened;
			if (result.outcome === "created") return { id };
			const text = [prompt, dropLaunch(id)].filter(Boolean).join("\n\n");
			if (result.outcome === "edited") {
				usePendingCloudCreatesStore
					.getState()
					.put(id, { launch: result.launch, draft: text });
				return { id };
			}
			const { error } = result;
			queryClient.setQueryData<CloudWorkspaceRow[] | undefined>(key, (rows) =>
				rows?.filter((listed) => listed.id !== id),
			);
			const after = afterFailedCreate({
				here: isWorkspaceFocused(navigation.getRootState(), id),
				chat: launch !== null,
				refused: billingRefusalKey(error) !== null,
				resent: reuse !== undefined,
				isAppPrompt: request.isAppPrompt,
			});
			if (after.leave) router.dismissTo("/");
			if (after.textToHome)
				usePendingCloudCreatesStore
					.getState()
					.put(homeDraftKey, { draft: text });
			if (!after.stay || !launch) throw error;
			captureFailure(error, branch, source);
			usePendingCloudCreatesStore.getState().put(id, {
				draft: text,
				failure: {
					launch,
					message: errorCopy(error),
					text,
					request: {
						...request,
						reuse: { id, launch: reuse?.launch ?? launch },
					},
				},
			});
			void queryClient.invalidateQueries({ queryKey: key });
			return null;
		},
		onSuccess: (
			created,
			{ branch, agent, model, effort, message, onCreated, source },
		) => {
			onCreated?.();
			if (!created) return;
			const { id } = created;
			// The API emits `workspace_created`; this is only the client asking.
			posthog.capture("workspace_create_requested", {
				workspace_id: id,
				organization_id: organizationId,
				host_kind: "cloud",
				source: source ?? "mobile_composer",
				base_branch: branch,
				agent: agent && message.text.trim() ? agent : null,
				model,
				effort,
			});
			useAppReviewStore.getState().recordWorkspaceCreated();
			usePendingCloudCreatesStore.getState().put(id, { created: true });
			void queryClient.invalidateQueries({
				queryKey: getCloudWorkspacesQueryKey(organizationId),
			});
		},
		onError: (error, { branch, source, describeFailure }) => {
			captureFailure(error, branch, source);
			alertFailure(
				i18n._(msg({ message: "Could not create cloud workspace" })),
				error,
				describeFailure?.(errorCopy(error)),
			);
		},
	});
}
