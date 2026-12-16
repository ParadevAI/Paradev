import { createFileRoute } from "@tanstack/react-router";
import { useWorkspaceHostUrl } from "renderer/hooks/host-service/useWorkspaceHostUrl";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import { AgentsSettingsPage } from "./components/AgentsSettingsPage";
import { HostAccountsView } from "./components/HostAccountsView";

export type AgentsSettingsSearch = {
	/**
	 * Config UUID or built-in preset id (e.g. "claude", "codex"). Retained for
	 * compatibility with older deep links; new links use the path parameter.
	 */
	agent?: string;
	accountKey?: string;
	workspaceId?: string;
};

export const Route = createFileRoute("/_authenticated/settings/agents/")({
	component: AgentsSettingsIndexRoute,
	validateSearch: (search: Record<string, unknown>): AgentsSettingsSearch => ({
		agent: typeof search.agent === "string" ? search.agent : undefined,
		accountKey:
			typeof search.accountKey === "string" ? search.accountKey : undefined,
		workspaceId:
			typeof search.workspaceId === "string" ? search.workspaceId : undefined,
	}),
});

function AgentsSettingsIndexRoute() {
	const { activeHostUrl } = useLocalHostService();
	const { accountKey, workspaceId } = Route.useSearch();
	const workspaceHostUrl = useWorkspaceHostUrl(workspaceId ?? null);
	if (workspaceId && workspaceHostUrl && workspaceHostUrl !== activeHostUrl) {
		return (
			<HostAccountsView
				hostUrl={workspaceHostUrl}
				focusedAccountKey={accountKey}
			/>
		);
	}
	return (
		<AgentsSettingsPage key={activeHostUrl} focusedAccountKey={accountKey} />
	);
}
