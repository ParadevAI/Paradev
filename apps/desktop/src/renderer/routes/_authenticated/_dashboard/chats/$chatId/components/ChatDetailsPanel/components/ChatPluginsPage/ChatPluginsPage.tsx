import type { Dev } from "@superset/chats-core";
import { useNavigate } from "@tanstack/react-router";
import { onePerName } from "renderer/hooks/usePluginCatalog";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import {
	DevPluginsSection,
	type PluginAccess,
} from "./components/DevPluginsSection";

interface ChatPluginsPageProps {
	devs: Dev[];
	/** Each section says whose plugins it lists. */
	named: boolean;
	/** Resolves to whether it saved. */
	onSave: (devId: string, patch: PluginAccess) => Promise<boolean>;
}

/** What the chat's Devs may use: the viewer's own Devs first, switched here, then the others saying who can. */
export function ChatPluginsPage({ devs, named, onSave }: ChatPluginsPageProps) {
	const navigate = useNavigate();
	const editableFirst = [
		...devs.filter((dev) => dev.plugins !== undefined),
		...devs.filter((dev) => dev.plugins === undefined),
	];
	const isOwner = editableFirst[0]?.plugins !== undefined;
	const list = cloudTrpc.plugins.list.useQuery(
		{ includeOrganization: true },
		{ staleTime: 60_000, enabled: isOwner },
	);
	const usable = list.data?.filter(
		(plugin) =>
			plugin.installed && plugin.enabled && plugin.name !== "superset",
	);
	// A Dev keeps its plugins by name, so one name is one switch.
	const installed = usable && onePerName(usable);
	return (
		<div className="flex flex-col gap-6 px-4 pb-8">
			{editableFirst.map((dev) => (
				<DevPluginsSection
					key={dev.id}
					dev={dev}
					named={named}
					installed={installed}
					hasLoadError={list.isError}
					onRetryLoad={() => void list.refetch()}
					onGetMorePlugins={() => void navigate({ to: "/plugins" })}
					onSave={(patch) => onSave(dev.id, patch)}
				/>
			))}
		</div>
	);
}
