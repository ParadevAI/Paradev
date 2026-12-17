import type { Dev } from "@superset/chats-core";
import { useNavigate } from "@tanstack/react-router";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { DevPluginsDialogView } from "./components/DevPluginsDialogView";

interface DevPluginsDialogProps {
	dev: Dev;
	onOpenChange: (open: boolean) => void;
	/** Resolves to whether it saved. */
	onSave: (patch: {
		paradevAccess: boolean;
		plugins: string[];
	}) => Promise<boolean>;
}

/**
 * What a Dev may use as its owner: Paradev itself and the owner's installed
 * plugins, each with a switch. Nothing is on until the owner says so.
 */
export function DevPluginsDialog({
	dev,
	onOpenChange,
	onSave,
}: DevPluginsDialogProps) {
	const navigate = useNavigate();
	const list = cloudTrpc.plugins.list.useQuery(
		{ includeOrganization: true },
		{ staleTime: 60_000 },
	);
	const installed = list.data?.filter(
		(plugin) =>
			plugin.installed && plugin.enabled && plugin.name !== "superset",
	);
	return (
		<DevPluginsDialogView
			dev={dev}
			installed={installed}
			hasLoadError={list.isError}
			onRetryLoad={() => void list.refetch()}
			onGetMorePlugins={() => {
				onOpenChange(false);
				void navigate({ to: "/plugins" });
			}}
			onOpenChange={onOpenChange}
			onSave={onSave}
		/>
	);
}
