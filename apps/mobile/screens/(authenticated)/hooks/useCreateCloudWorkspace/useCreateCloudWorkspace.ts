import { msg } from "@lingui/core/macro";
import { i18n } from "@superset/i18n";
import { supportsCloudAgentChat } from "@superset/shared/cloud-agent-launch";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { randomUUID } from "expo-crypto";
import { usePathname, useRouter } from "expo-router";
import { useRef } from "react";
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
import { provisioningRow } from "./utils/provisioningRow";

interface CreateCloudWorkspaceArgs extends CloudCreateRequest {
	message: PromptInputMessage;
	/** Resend from a failed create's screen, which stays and takes the new id. */
	inPlace?: boolean;
}

function failureCopy(error: unknown): string {
	return transportFailureKind(error)
		? errorCopy(error)
		: i18n._(msg({ message: "Could not create cloud workspace" }));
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
	const shownInPlace = useRef(new WeakSet<object>());

	return useMutation({
		mutationFn: async ({
			branch,
			environmentId,
			agent,
			model,
			effort,
			message,
			attachmentFileIds,
			onCreated,
			inPlace,
		}: CreateCloudWorkspaceArgs) => {
			if (!organizationId) throw new Error("No active organization");
			if (!environmentId) {
				throw new Error(
					"Add an environment in Settings before creating a cloud workspace",
				);
			}
			const prompt = message.text.trim();
			// Only with something to say: an empty prompt leaves it idle.
			const launchAgent = agent && prompt ? agent : undefined;
			const id = randomUUID();
			const launch =
				supportsCloudAgentChat(launchAgent) && (await resolveAcpChatEnabled())
					? {
							sessionId: randomUUID(),
							terminalId: randomUUID(),
							prompt,
							startedAt: Date.now(),
						}
					: null;
			const key = getCloudWorkspacesQueryKey(organizationId);
			const row = provisioningRow({
				id,
				organizationId,
				environmentId,
				branch,
				prompt: prompt || null,
			});
			usePendingCloudCreatesStore.getState().put(id, { row, launch });
			// Seed the list before navigating, or the workspace screen flashes
			// "not found" for one refetch round trip.
			queryClient.setQueryData<CloudWorkspaceRow[] | undefined>(key, (rows) =>
				rows ? [row, ...rows] : [row],
			);
			if (inPlace) {
				router.setParams({ id, tab: launch?.sessionId });
			} else {
				router.push(
					`/(authenticated)/workspace/${id}${launch ? `?tab=${launch.sessionId}` : ""}`,
				);
			}
			const creating = apiClient.cloudWorkspace.create.mutate({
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
				agentTerminalId: launch?.terminalId,
				agentSessionId: launch?.sessionId,
				// Only with an agent to hand them to.
				...(launchAgent && attachmentFileIds.length > 0
					? { attachmentFileIds }
					: {}),
			});
			return creating.catch((error: unknown) => {
				const followUps = dropLaunch(id);
				queryClient.setQueryData<CloudWorkspaceRow[] | undefined>(key, (rows) =>
					rows?.filter((listed) => listed.id !== id),
				);
				if (!pathnameRef.current.startsWith(`/workspace/${id}`)) throw error;
				// A plan refusal keeps its own alert, which offers Manage plan.
				if (billingRefusalKey(error) !== null) {
					router.dismissTo("/");
					throw error;
				}
				usePendingCloudCreatesStore.getState().put(id, {
					failure: {
						message: failureCopy(error),
						text: [prompt, followUps].filter(Boolean).join("\n\n"),
						request: {
							branch,
							environmentId,
							agent,
							model,
							effort,
							attachmentFileIds,
							onCreated,
						},
					},
				});
				if (error instanceof Object) shownInPlace.current.add(error);
				throw error;
			});
		},
		onSuccess: (
			{ id },
			{ branch, agent, model, effort, message, onCreated },
		) => {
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
			posthog.capture("workspace_create_failed", {
				organization_id: organizationId,
				host_kind: "cloud",
				source: "mobile_composer",
				base_branch: branch,
				// Stable English, never the display copy below.
				failure_kind: transportFailureKind(error) ?? "server",
			});
			if (shownInPlace.current.has(error)) return;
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
