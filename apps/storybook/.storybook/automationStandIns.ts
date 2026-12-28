import path from "node:path";
import type { Plugin } from "vite";

const dashboard = path.resolve(
	import.meta.dirname,
	"../../desktop/src/renderer/routes/_authenticated/_dashboard",
);
const automationDir = path.join(dashboard, "automations");
const devicePicker =
	"renderer/routes/_authenticated/components/DashboardNewWorkspaceModal/components/DashboardNewWorkspaceForm/components/DevicePicker";
const scopedImports = new Map([
	[devicePicker, "DevicePicker.tsx"],
	[
		"renderer/routes/_authenticated/_dashboard/hooks/useCreateAutomation",
		"useCreateAutomation.ts",
	],
	[
		"renderer/routes/_authenticated/_dashboard/hooks/useFailedAutomations",
		"useFailedAutomations.ts",
	],
]);
const scope = "?automation-story";
const sources = new Set([
	"renderer/lib/auth-client",
	"renderer/lib/api-trpc-client",
	"renderer/components/Paywall",
	"renderer/hooks/useCreateAgentSession",
	"renderer/hooks/useAgentChoices",
	"renderer/hooks/useCurrentPlan",
	"renderer/hooks/useCloudWorkspaces",
	"renderer/hooks/host-service/useHostTargetUrl",
	"renderer/hooks/host-projects/useRecentProjects",
	"renderer/hooks/known-hosts/useKnownHosts",
	"renderer/routes/_authenticated/hooks/useIsOrganizationOwner",
	"renderer/routes/_authenticated/providers/LocalHostServiceProvider",
	"renderer/routes/_authenticated/providers/HostWorkspacesProvider",
	"renderer/routes/_authenticated/hooks/useMachineSizeOptions",
	`${devicePicker}/hooks/useWorkspaceHostOptions/useWorkspaceHostOptions`,
	"./hooks/useWorkspaceHostOptions",
]);

export function automationStandIns(): Plugin {
	return {
		name: "automation-stand-ins",
		enforce: "pre",
		resolveId(source, importer) {
			if (
				!importer?.startsWith(`${automationDir}/`) &&
				!importer?.endsWith(scope)
			)
				return null;
			const file = scopedImports.get(source);
			if (file)
				return path.resolve(dashboard, "../../../..", source, file) + scope;
			if (!sources.has(source)) return null;
			return path.join(automationDir, "storybook/standIns.ts");
		},
	};
}
