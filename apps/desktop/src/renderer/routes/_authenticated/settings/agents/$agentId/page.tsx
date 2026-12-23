import { createFileRoute } from "@tanstack/react-router";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import { AgentsSettingsPage } from "../components/AgentsSettingsPage";

export const Route = createFileRoute(
	"/_authenticated/settings/agents/$agentId/",
)({
	component: AgentSettingsRoute,
});

function AgentSettingsRoute() {
	const { activeHostUrl } = useLocalHostService();
	return <AgentsSettingsPage key={activeHostUrl} />;
}
