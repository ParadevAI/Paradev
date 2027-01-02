import { signsInOnWorkspace } from "@superset/shared/cloud-agent-launch";
import { waitForApproval } from "@superset/shared/wait-for-approval";
import { useNavigate } from "@tanstack/react-router";
import { useCallback, useMemo } from "react";
import { useCloudWorkspaces } from "renderer/hooks/useCloudWorkspaces";
import { authClient } from "renderer/lib/auth-client";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { electronTrpc } from "renderer/lib/electron-trpc";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { useWorkspace } from "renderer/routes/_authenticated/_dashboard/workspace/providers/WorkspaceProvider";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import type { AgentSignIn } from "../../../../providers/TurnFailureActionsProvider";
import { manualSignInFor } from "./manualSignInFor";

const AGENTS: Record<string, { label: string; login: string }> = {
	claude: { label: "Claude", login: "claude auth login" },
	codex: { label: "Codex", login: "codex login" },
	grok: { label: "Grok", login: "grok login" },
};

export function useAgentSignIn(presetId: string | undefined): {
	manualSignIn: boolean;
	openAgentSettings: () => void;
	agentSignIn: AgentSignIn | undefined;
} {
	const navigate = useNavigate();
	const openAgentSettings = useCallback(
		() =>
			void navigate(
				presetId
					? { to: "/settings/agents/$agentId", params: { agentId: presetId } }
					: { to: "/settings/agents" },
			),
		[navigate, presetId],
	);
	const { workspace, hostUrl } = useWorkspace();
	const { activeHostUrl } = useLocalHostService();
	const { workspaces } = useCloudWorkspaces();
	const { data: session } = authClient.useSession();
	const box = workspaces?.find((row) => row.id === workspace.hostId);
	const userId = session?.user?.id;
	const ownBox = Boolean(box && userId && box.createdBy?.userId === userId);
	const credentials = cloudTrpc.agentCredential.list.useQuery(undefined, {
		enabled: ownBox && Boolean(presetId),
	});
	const manualSignIn = manualSignInFor({
		presetId,
		creatorUserId: box?.createdBy?.userId,
		userId,
		credentials: credentials.data ?? [],
	});

	const { mutate: openUrl } = electronTrpc.external.openUrl.useMutation();
	const boxId = box?.id;

	const agentSignIn = useMemo<AgentSignIn | undefined>(() => {
		const agent = presetId ? AGENTS[presetId] : undefined;
		if (!presetId || !agent) return undefined;
		if (boxId && !ownBox) return undefined;
		if (!boxId || signsInOnWorkspace(presetId)) {
			return { label: agent.label, mode: "command", command: agent.login };
		}
		if (!activeHostUrl) return undefined;
		const accounts = getHostServiceClientByUrl(activeHostUrl).agentRouter;
		// The box reads its accounts again, so the restarted agent finds the new one.
		const refreshBox = () =>
			getHostServiceClientByUrl(hostUrl).agentRouter.accounts.query();
		const saveApiKey = async (key: string) => {
			await accounts.addApiKey.mutate({
				agent: presetId === "claude" ? "claude" : "codex",
				key,
			});
			await refreshBox();
		};
		if (presetId === "claude") {
			return {
				label: agent.label,
				mode: "token",
				saveToken: async (token) => {
					await accounts.addClaudeToken.mutate({ token });
					await refreshBox();
				},
				saveApiKey,
			};
		}
		return {
			label: agent.label,
			mode: "device",
			openUrl,
			startDeviceCode: async () => {
				const { id, ...code } = await accounts.startChatgptSignIn.mutate();
				return { ...code, handle: id };
			},
			waitForDeviceCode: async (code, signal) => {
				await waitForApproval({
					isApproved: async () => {
						const { status } = await accounts.pollChatgptSignIn.mutate({
							id: code.handle,
						});
						return status === "done";
					},
					intervalMs: code.intervalSeconds * 1000,
					signal,
				});
				await refreshBox();
			},
			saveApiKey,
		};
	}, [presetId, boxId, ownBox, activeHostUrl, hostUrl, openUrl]);

	return { manualSignIn, openAgentSettings, agentSignIn };
}
