import { msg } from "@lingui/core/macro";
import { i18n } from "@superset/i18n";
import { supportsCloudAgentChat } from "@superset/shared/cloud-agent-launch";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { randomUUID } from "expo-crypto";
import { usePathname, useRouter } from "expo-router";
import { useCallback, useRef } from "react";
import { Alert } from "react-native";
import type { PromptInputMessage } from "@/components/ai-elements/prompt-input";
import type { CloudWorkspaceRow } from "@/hooks/useCloudWorkspaces";
import {
	type CloudCreateRequest,
	getCloudWorkspacesQueryKey,
	usePendingCloudCreatesStore,
} from "@/hooks/useCloudWorkspaces";
import { useSession } from "@/lib/auth/client";
import {
	billingRefusalKey,
	errorCopy,
	transportFailureKind,
} from "@/lib/errors";
import { posthog } from "@/lib/posthog";
import { apiClient } from "@/lib/trpc/client";
import { recordUpgradeIntent, useUpgrade } from "@/lib/upgrade";
import { useResolveAcpChatEnabled } from "@/screens/(authenticated)/hooks/useAcpChatEnabled";
import { useAppReviewStore } from "@/screens/(authenticated)/stores/appReviewStore";
import { dropLaunch } from "@/screens/(authenticated)/workspace/[id]/WorkspaceScreen/utils/pendingLaunch";
import { attemptCloudCreate } from "./utils/attemptCloudCreate";
import { provisioningRow } from "./utils/provisioningRow";

interface CreateCloudWorkspaceArgs extends CloudCreateRequest {
	message: PromptInputMessage;
	onCreated?: () => void;
}

export function useCreateCloudWorkspace() {
	const router = useRouter();
	const queryClient = useQueryClient();
	const { data: session } = useSession();
	const organizationId = session?.session?.activeOrganizationId ?? null;
	const { canManagePlan, openBillingSettings } = useUpgrade();
	const resolveAcpChatEnabled = useResolveAcpChatEnabled();
	const pathname = usePathname();
	const pathnameRef = useRef(pathname);
	pathnameRef.current = pathname;
	const captureFailure = useCallback(
		(error: unknown, branch: string | null) =>
			posthog.capture("workspace_create_failed", {
				organization_id: organizationId,
				host_kind: "cloud",
				source: "mobile_composer",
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
			...request
		}: CreateCloudWorkspaceArgs): Promise<{ id: string } | null> => {
			const { branch, environmentId, agent, model, effort, reuse } = request;
			if (!organizationId) throw new Error("No active organization");
			if (!environmentId) {
				throw new Error(
					"Add an environment in Settings before creating a cloud workspace",
				);
			}
			const prompt = message.text.trim();
			// Only with something to say: an empty prompt leaves it idle.
			const launchAgent = agent && prompt ? agent : undefined;
			const chat =
				supportsCloudAgentChat(launchAgent) && (await resolveAcpChatEnabled());
			const seen: {
				launch: NonNullable<CloudCreateRequest["reuse"]>["launch"] | null;
				prompt: string | null;
			} = { launch: null, prompt: null };
			const key = getCloudWorkspacesQueryKey(organizationId);
			const { ids, outcome, error } = await attemptCloudCreate({
				reuse: reuse && {
					id: reuse.id,
					sessionId: reuse.launch.sessionId,
					terminalId: reuse.launch.terminalId,
				},
				newId: randomUUID,
				open: ({ id, sessionId, terminalId }) => {
					const launch = chat
						? { sessionId, terminalId, prompt, startedAt: Date.now() }
						: null;
					seen.launch = launch;
					const row = provisioningRow({
						id,
						organizationId,
						environmentId,
						branch,
						prompt: prompt || null,
					});
					usePendingCloudCreatesStore
						.getState()
						.put(id, { row, launch, failure: null });
					// Seed the list before navigating, or the workspace screen flashes
					// "not found" for one refetch round trip.
					queryClient.setQueryData<CloudWorkspaceRow[] | undefined>(
						key,
						(rows) => [
							row,
							...(rows ?? []).filter((listed) => listed.id !== id),
						],
					);
					if (!reuse) {
						router.push(
							`/(authenticated)/workspace/${id}${launch ? `?tab=${sessionId}` : ""}`,
						);
					}
				},
				create: ({ id, sessionId, terminalId }) =>
					apiClient.cloudWorkspace.create.mutate({
						organizationId,
						environmentId,
						id,
						prompt: prompt || undefined,
						// Omitted when unresolved: the server falls back to the repo's
						// actual default branch, which the client must not guess.
						branch: branch ?? undefined,
						agent: launchAgent,
						model: launchAgent ? (model ?? undefined) : undefined,
						effort: launchAgent ? (effort ?? undefined) : undefined,
						agentTerminalId: chat ? terminalId : undefined,
						agentSessionId: chat ? sessionId : undefined,
						// Only with an agent to hand them to.
						...(launchAgent && request.attachmentFileIds.length > 0
							? { attachmentFileIds: request.attachmentFileIds }
							: {}),
					}),
				listed: (id) =>
					apiClient.cloudWorkspace.list
						.query({ organizationId })
						.then((rows) => {
							const row = rows.find((listed) => listed.id === id);
							seen.prompt = row?.prompt ?? null;
							return row !== undefined;
						}),
			});
			const { id } = ids;
			const { launch } = seen;
			const landedAsSent = !reuse || seen.prompt === prompt;
			if (outcome === "created" || (outcome === "landed" && landedAsSent))
				return { id };
			const text = [prompt, dropLaunch(id)].filter(Boolean).join("\n\n");
			if (outcome === "landed" && reuse) {
				usePendingCloudCreatesStore.getState().put(id, {
					launch: { ...reuse.launch, prompt: seen.prompt ?? "" },
					draft: text,
				});
				return { id };
			}
			queryClient.setQueryData<CloudWorkspaceRow[] | undefined>(key, (rows) =>
				rows?.filter((listed) => listed.id !== id),
			);
			const here = pathnameRef.current.startsWith(`/workspace/${id}`);
			if (!here || !launch || billingRefusalKey(error) !== null) {
				if (here) router.dismissTo("/");
				throw error;
			}
			captureFailure(error, branch);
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
			{ branch, agent, model, effort, message, onCreated },
		) => {
			if (!created) return;
			const { id } = created;
			// The API emits `workspace_created`; this is only the client asking.
			posthog.capture("workspace_create_requested", {
				workspace_id: id,
				organization_id: organizationId,
				host_kind: "cloud",
				source: "mobile_composer",
				base_branch: branch,
				agent: agent && message.text.trim() ? agent : null,
				model,
				effort,
			});
			useAppReviewStore.getState().recordWorkspaceCreated();
			usePendingCloudCreatesStore.getState().put(id, { row: null });
			void queryClient.invalidateQueries({
				queryKey: getCloudWorkspacesQueryKey(organizationId),
			});
			onCreated?.();
		},
		onError: (error, { branch }) => {
			captureFailure(error, branch);
			const refusal = billingRefusalKey(error) !== null;
			if (refusal && !canManagePlan) recordUpgradeIntent("cloud-workspaces");
			Alert.alert(
				i18n._(
					msg({
						message: "Could not create cloud workspace",
					}),
				),
				errorCopy(error),
				refusal && canManagePlan
					? [
							{ style: "cancel", text: i18n._(msg({ message: "Dismiss" })) },
							{
								onPress: openBillingSettings,
								text: i18n._(msg({ message: "Manage plan" })),
							},
						]
					: undefined,
			);
		},
	});
}
