import { createFileRoute } from "@tanstack/react-router";
import { AgentUsageSettings } from "./components/AgentUsageSettings";

export const Route = createFileRoute("/_authenticated/settings/agent-usage/")({
	component: AgentUsageSettings,
});
