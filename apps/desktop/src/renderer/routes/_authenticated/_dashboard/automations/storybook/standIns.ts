import { HOST_AGENT_PRESETS } from "@superset/shared/host-agent-presets";
import { fn } from "storybook/test";
import { apiTrpcClient } from "./fixtures";
export { apiTrpcClient };

export const authClient = {
	useSession: () => ({
		data: { user: { id: "owner" }, session: { activeOrganizationId: "team" } },
	}),
};
export const useIsOrganizationOwner = () => true;
export const useCurrentPlan = () => ({ plan: "pro" });
export const GATED_FEATURES = { AUTOMATIONS: "automations" };
const allow = (_feature: string, action: () => unknown) => action();
export const usePaywall = () => ({
	isReady: true,
	hasAccess: () => true,
	gateFeature: allow,
	runGatedFeature: allow,
});
export const useCreateAgentSession = () => ({
	createSession: fn(),
	isPending: false,
});
const agents = HOST_AGENT_PRESETS.filter(({ presetId }) =>
	["claude", "codex", "opencode", "agy"].includes(presetId),
).map(({ presetId, label }) => ({
	id: presetId,
	label,
	presetId,
	launchPresetId: presetId,
}));
export const useAgentChoices = () => ({ agents, isFetched: true });
export const useHostUrl = () => null;
export const useLocalHostService = () => ({
	machineId: "local",
	activeHostUrl: null,
});
export const useWorkspaceHostOptions = () => ({
	localHostId: "local",
	currentDeviceName: "MacBook Pro",
	localHostIsOnline: true,
	otherHosts: [],
});
const projects = [
	{ id: "project", name: "paradev", iconUrl: null },
	{ id: "docs-site", name: "Docs site", iconUrl: null },
];
export const useRecentProjects = () => projects;
const workspaces = [
	{
		id: "workspace",
		projectId: "project",
		hostId: "local",
		name: "Release prep",
		tags: ["release", "qa"],
		createdAt: "2026-12-02T09:00:00Z",
	},
];
export const useHostWorkspaces = () => ({ workspaces, isReady: true });
export const useKnownHosts = () => ({ hosts: [] });
export const useCloudWorkspaces = () => ({ workspaces: [] });
export const useMachineSizeOptions = () => ({
	options: [{ size: "large", name: "Large", spec: "8 vCPU, 16 GB RAM" }],
});
