import { useLingui } from "@lingui/react/macro";
import { FEATURE_FLAGS } from "@superset/shared/constants";
import { toast } from "@superset/ui/sonner";
import { createFileRoute } from "@tanstack/react-router";
import { useFeatureFlagEnabled } from "posthog-js/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Redirect } from "renderer/components/Redirect";
import { env } from "renderer/env.renderer";
import { usePluginCatalog } from "renderer/hooks/usePluginCatalog";
import { useInstallAfterConnect } from "renderer/routes/_authenticated/_dashboard/hooks/useInstallAfterConnect";
import { isTrueSearchParam } from "renderer/routes/_authenticated/_dashboard/utils/isTrueSearchParam";
import { PluginDetail } from "./components/PluginDetail";

export type PluginDetailSearch = {
	marketplace?: string;
	connect?: boolean;
	connected?: string;
	error?: string;
	owner?: string;
};

export const Route = createFileRoute(
	"/_authenticated/_dashboard/plugins/$pluginName/",
)({
	component: PluginDetailPage,
	validateSearch: (search: Record<string, unknown>): PluginDetailSearch => ({
		marketplace:
			typeof search.marketplace === "string" ? search.marketplace : undefined,
		connect: isTrueSearchParam(search.connect) ? true : undefined,
		connected:
			typeof search.connected === "string" ? search.connected : undefined,
		error: typeof search.error === "string" ? search.error : undefined,
		owner: typeof search.owner === "string" ? search.owner : undefined,
	}),
});

function useConnectOutcome(plugin: string, onConnected: () => void) {
	const { t } = useLingui();
	const navigate = Route.useNavigate();
	const { connected, error, owner, marketplace } = Route.useSearch();
	const onConnectedRef = useRef(onConnected);
	onConnectedRef.current = onConnected;

	useEffect(() => {
		if (connected === undefined && !error) return;

		if (connected !== undefined) {
			const label = plugin;
			toast.success(t({ message: `Connected ${label}` }));
			onConnectedRef.current();
		} else if (error === "oauth_denied") {
			toast.error(
				t({ message: `You declined the ${plugin} authorization request.` }),
			);
		} else if (error === "not_installed") {
			toast.error(t({ message: `${plugin} is no longer installed.` }));
		} else if (error === "invalid_state") {
			toast.error(
				t({
					message: `That ${plugin} sign-in link expired. Try connecting again.`,
				}),
			);
		} else if (error === "not_configured") {
			toast.error(
				t({
					message: `${plugin} has no OAuth client configured on this deployment yet.`,
				}),
			);
		} else if (error === "account_already_linked") {
			toast.error(
				owner
					? t({
							message: `This ${plugin} account is already connected to another Paradev organization by ${owner}. Ask them to disconnect it there first.`,
						})
					: t({
							message: `This ${plugin} account is already connected by another Paradev organization.`,
						}),
			);
		} else {
			toast.error(t({ message: `Could not connect ${plugin}. Try again.` }));
		}

		void navigate({ search: { marketplace }, replace: true });
	}, [connected, error, owner, marketplace, navigate, plugin, t]);
}

function PluginDetailPage() {
	const { pluginName } = Route.useParams();
	const isEnabled = useFeatureFlagEnabled(FEATURE_FLAGS.PLUGINS);
	const { connect, marketplace } = Route.useSearch();
	const { plugins, isLoading } = usePluginCatalog({
		allMarketplaces: Boolean(marketplace),
	});
	const plugin = plugins.find(
		(entry) =>
			entry.name === pluginName &&
			(!marketplace || entry.marketplace === marketplace),
	);
	const navigate = Route.useNavigate();

	const installAfterConnect = useInstallAfterConnect();
	const onConnected = useCallback(
		() =>
			void installAfterConnect(pluginName, marketplace).catch(
				(error: unknown) =>
					console.error(
						"[plugins] install after connect failed",
						pluginName,
						error,
					),
			),
		[installAfterConnect, pluginName, marketplace],
	);
	const [connectedCount, setConnectedCount] = useState(0);
	const onConnectOutcome = useCallback(() => {
		setConnectedCount((count) => count + 1);
		onConnected();
	}, [onConnected]);

	useConnectOutcome(
		plugin?.interface.displayName ?? pluginName,
		onConnectOutcome,
	);

	useEffect(() => {
		if (connect) void navigate({ search: { marketplace }, replace: true });
	}, [connect, marketplace, navigate]);

	if (env.NODE_ENV !== "development") {
		if (isEnabled === undefined) return null;
		if (!isEnabled) return <Redirect to="/workspaces" />;
	}
	if (isLoading) return null;
	if (!plugin) return <Redirect to="/plugins" />;

	return (
		<PluginDetail
			plugin={plugin}
			openConnect={connect}
			connectedCount={connectedCount}
			onConnected={onConnected}
		/>
	);
}
