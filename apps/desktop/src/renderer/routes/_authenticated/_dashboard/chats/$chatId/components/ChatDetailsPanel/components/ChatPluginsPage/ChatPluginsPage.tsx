import { useLingui } from "@lingui/react/macro";
import type { Dev } from "@superset/chats-core";
import { errorMessage } from "@superset/i18n/errors";
import { toast } from "@superset/ui/sonner";
import { useNavigate } from "@tanstack/react-router";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import {
	DevPluginsSection,
	type PluginAccess,
} from "./components/DevPluginsSection";
import {
	type GroupDevPlugin,
	GroupPluginsSection,
} from "./components/GroupPluginsSection";

interface ChatPluginsPageProps {
	devs: Dev[];
	/** Each section says whose plugins it lists. */
	named: boolean;
	meId: string;
	isGroupOwner: boolean;
	/** What members turned on for the group's Devs; undefined until it has loaded. */
	groupPlugins: GroupDevPlugin[] | undefined;
	hasGroupLoadError: boolean;
	/** Settles once `groupPlugins` is new. */
	onReloadGroup: () => Promise<unknown>;
	/** Resolves to whether it saved. */
	onSave: (devId: string, patch: PluginAccess) => Promise<boolean>;
}

const PARADEV_PLUGINS = ["superset", "paradev"];

/** What the chat's Devs may use: the viewer's own Devs first, then the group's, then the others saying who can change them. */
export function ChatPluginsPage({
	devs,
	named,
	meId,
	isGroupOwner,
	groupPlugins,
	hasGroupLoadError,
	onReloadGroup,
	onSave,
}: ChatPluginsPageProps) {
	const { t } = useLingui();
	const navigate = useNavigate();
	const isGroups = (dev: Dev) => dev.ownerId === null;
	const isOwn = (dev: Dev) => !isGroups(dev) && dev.plugins !== undefined;
	const ordered = [
		...devs.filter(isOwn),
		...devs.filter(isGroups),
		...devs.filter((dev) => !isOwn(dev) && !isGroups(dev)),
	];
	const list = cloudTrpc.plugins.list.useQuery(
		{ includeOrganization: true },
		{
			staleTime: 60_000,
			enabled: devs.some((dev) => isOwn(dev) || isGroups(dev)),
		},
	);
	const installed = list.data?.filter(
		(plugin) =>
			plugin.installed && plugin.enabled && plugin.name !== "superset",
	);
	const connected = installed?.filter(
		(plugin) =>
			!PARADEV_PLUGINS.includes(plugin.name) &&
			(plugin.connector === null || plugin.connections.length > 0),
	);
	const own = connected?.map((plugin) => ({
		...plugin,
		accounts: plugin.connections.map(({ id, user, account }) => ({
			id,
			label: user ?? account ?? plugin.displayName,
		})),
	}));
	const settled = {
		onSettled: () => onReloadGroup(),
		onError: (error: unknown) => {
			toast.error(
				errorMessage(error, t({ message: "Couldn't change the plugin" })),
			);
		},
	};
	const turnOn = cloudTrpc.chats.groupDevPlugins.turnOn.useMutation(settled);
	const turnOff = cloudTrpc.chats.groupDevPlugins.turnOff.useMutation(settled);
	const getMorePlugins = () => void navigate({ to: "/plugins" });
	return (
		<div className="flex flex-col gap-6 px-4 pb-8">
			{ordered.map((dev) =>
				isGroups(dev) ? (
					<GroupPluginsSection
						key={dev.id}
						dev={dev}
						named={named}
						meId={meId}
						isGroupOwner={isGroupOwner}
						inUse={groupPlugins?.filter(({ devId }) => devId === dev.id)}
						own={own}
						hasLoadError={
							(!groupPlugins && hasGroupLoadError) ||
							(!connected && list.isError)
						}
						onRetryLoad={() => {
							void onReloadGroup();
							void list.refetch();
						}}
						onGetMorePlugins={getMorePlugins}
						onTurnOn={(app) =>
							turnOn.mutateAsync({ devId: dev.id, app }).catch(() => null)
						}
						onTurnOff={(app) =>
							turnOff.mutateAsync({ devId: dev.id, app }).catch(() => null)
						}
					/>
				) : (
					<DevPluginsSection
						key={dev.id}
						dev={dev}
						named={named}
						installed={installed}
						hasLoadError={list.isError}
						onRetryLoad={() => void list.refetch()}
						onGetMorePlugins={getMorePlugins}
						onSave={(patch) => onSave(dev.id, patch)}
					/>
				),
			)}
		</div>
	);
}
