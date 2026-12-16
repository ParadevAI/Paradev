import { createFileRoute } from "@tanstack/react-router";
import { AgentsSettings } from "./components/AgentsSettings";

export type AgentConfigsSearch = {
	agent?: string;
};

export const Route = createFileRoute("/_authenticated/settings/agent-configs/")(
	{
		component: AgentConfigsPage,
		validateSearch: (search: Record<string, unknown>): AgentConfigsSearch => ({
			agent: typeof search.agent === "string" ? search.agent : undefined,
		}),
	},
);

function AgentConfigsPage() {
	const { agent } = Route.useSearch();
	return <AgentsSettings initialAgentId={agent} />;
}
