import { createFileRoute } from "@tanstack/react-router";
import { useWorkspaceHostTarget } from "renderer/hooks/host-service/useWorkspaceHostUrl";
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
	const target = useWorkspaceHostTarget(workspaceId ?? null);
	if (workspaceId && target.status === "loading") return null;
	if (
		workspaceId &&
		target.status === "ready" &&
		target.url !== activeHostUrl
	) {
		return (
			<HostAccountsView hostUrl={target.url} focusedAccountKey={accountKey} />
		);
	}
	return (
		<AgentsSettingsPage key={activeHostUrl} focusedAccountKey={accountKey} />
	);
}
