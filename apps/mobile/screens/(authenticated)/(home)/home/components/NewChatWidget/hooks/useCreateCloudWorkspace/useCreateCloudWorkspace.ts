import { msg } from "@lingui/core/macro";
import { i18n } from "@superset/i18n";
import { supportsCloudAgentChat } from "@superset/shared/cloud-agent-launch";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { randomUUID } from "expo-crypto";
import { useRouter } from "expo-router";
import { Alert } from "react-native";
import type { PromptInputMessage } from "@/components/ai-elements/prompt-input";
import type { CloudWorkspaceRow } from "@/hooks/useCloudWorkspaces";
import {
	getCloudWorkspacesQueryKey,
	usePendingCloudCreatesStore,
	withPendingCloudCreates,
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
import { provisioningRow } from "./utils/provisioningRow";

interface CreateCloudWorkspaceArgs {
	/** Null means the repo's default branch, resolved by the branch query. */
	branch: string | null;
	/** Null when no environment exists yet; create cannot proceed without one. */
	environmentId: string | null;
	/** Built-in agent to launch with the message as its prompt; null for none. */
	agent: string | null;
	/** Null launches the agent's own default. Ignored without an agent. */
	model: string | null;
	effort: string | null;
	message: PromptInputMessage;
	/** Already-uploaded cloud ids; the sandbox pulls the bytes once it is up. */
	attachmentFileIds: string[];
	onCreated?: () => void;
}

export function useCreateCloudWorkspace() {
	const router = useRouter();
	const queryClient = useQueryClient();
	const { data: session } = useSession();
	const organizationId = session?.session?.activeOrganizationId ?? null;
	const { canManagePlan, openBillingSettings } = useUpgrade();
	const resolveAcpChatEnabled = useResolveAcpChatEnabled();

	return useMutation({
		mutationFn: async ({
			branch,
			environmentId,
			agent,
			model,
			effort,
			message,
			attachmentFileIds,
		}: CreateCloudWorkspaceArgs) => {
			if (!organizationId) throw new Error("No active organization");
			if (!environmentId) {
				throw new Error(
					"Add an environment in Settings before creating a cloud workspace",
				);
			}
			const prompt = message.text.trim();
			const launchAgent = agent && prompt ? agent : undefined;
			const id = randomUUID();
			const agentTerminalId = launchAgent ? randomUUID() : undefined;
			const chat =
				supportsCloudAgentChat(launchAgent) && (await resolveAcpChatEnabled());
			const agentSessionId = chat ? randomUUID() : undefined;
			const key = getCloudWorkspacesQueryKey(organizationId);
			const row = provisioningRow({
				id,
				organizationId,
				environmentId,
				branch,
				prompt: prompt || null,
				now: new Date(),
			});
			usePendingCloudCreatesStore
				.getState()
				.begin(
					row,
					agentSessionId ? { sessionId: agentSessionId, prompt } : null,
				);
			queryClient.setQueryData<CloudWorkspaceRow[] | undefined>(key, (rows) =>
				withPendingCloudCreates(rows ?? [], [row]),
			);
			router.push(
				agentSessionId
					? `/(authenticated)/workspace/${id}?tab=${agentSessionId}`
					: `/(authenticated)/workspace/${id}`,
			);
			try {
				return await apiClient.cloudWorkspace.create.mutate({
					organizationId,
					environmentId,
					id,
					prompt: prompt || undefined,
					branch: branch ?? undefined,
					agent: launchAgent,
					model: launchAgent ? (model ?? undefined) : undefined,
					effort: launchAgent ? (effort ?? undefined) : undefined,
					agentTerminalId,
					agentSessionId,
					...(launchAgent && attachmentFileIds.length > 0
						? { attachmentFileIds }
						: {}),
				});
			} catch (error) {
				usePendingCloudCreatesStore.getState().fail(id);
				queryClient.setQueryData<CloudWorkspaceRow[] | undefined>(key, (rows) =>
					rows?.filter((listed) => listed.id !== id),
				);
				router.dismissTo("/");
				throw error;
			}
		},
		onSuccess: (
			row: CloudWorkspaceRow,
			{ branch, agent, model, effort, message, onCreated },
		) => {
			// The API emits `workspace_created`; this is only the client asking.
			posthog.capture("workspace_create_requested", {
				workspace_id: row.id,
				organization_id: organizationId,
				host_kind: "cloud",
				source: "mobile_composer",
				base_branch: branch,
				agent: agent && message.text.trim() ? agent : null,
				model,
				effort,
			});
			useAppReviewStore.getState().recordWorkspaceCreated();
			const key = getCloudWorkspacesQueryKey(organizationId);
			queryClient.setQueryData<CloudWorkspaceRow[] | undefined>(key, (rows) => [
				row,
				...(rows ?? []).filter((listed) => listed.id !== row.id),
			]);
			usePendingCloudCreatesStore.getState().settle(row.id);
			void queryClient.invalidateQueries({ queryKey: key });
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
