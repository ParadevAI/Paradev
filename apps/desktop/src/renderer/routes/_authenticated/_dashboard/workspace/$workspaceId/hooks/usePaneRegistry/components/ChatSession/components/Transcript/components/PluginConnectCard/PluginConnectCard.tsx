import type { PluginConnectRequest } from "@superset/shared/plugins/connect-request";
import { useCallback, useState } from "react";
import { ConnectConnectorDialog } from "renderer/components/ConnectorSection/components/ConnectConnectorDialog";
import { useConnector } from "renderer/components/ConnectorSection/hooks/useConnector";
import { PluginIcon } from "renderer/components/PluginIcon";
import { useTurnFailureActions } from "../../../../providers/TurnFailureActionsProvider";
import { useTranscriptPlugins } from "../../providers/TranscriptPluginsProvider";
import {
	PluginConnectCardView,
	type PluginConnectPhase,
} from "./components/PluginConnectCardView";

export function PluginConnectCard({
	request,
}: {
	request: PluginConnectRequest;
}) {
	const plugins = useTranscriptPlugins();
	const displayName =
		plugins.find((plugin) => plugin.name === request.plugin)?.displayName ??
		request.connectorLabel;
	const actions = useTurnFailureActions();
	const [waiting, setWaiting] = useState(false);
	const [dialogOpen, setDialogOpen] = useState(false);
	const [continued, setContinued] = useState(false);
	const onConnected = useCallback(() => setWaiting(true), []);
	const { connector, connections, openOAuth } = useConnector(
		request.connector,
		undefined,
		onConnected,
	);
	const healthy = connections.some((connection) => !connection.needsReauth);

	const methods = connector?.methods ?? [];
	const [onlyMethod] = methods;
	const browserOnly =
		methods.length === 1 && onlyMethod && onlyMethod.type !== "api_key";

	const onConnect = () => {
		if (browserOnly) {
			openOAuth(onlyMethod.type);
			setWaiting(true);
			return;
		}
		setDialogOpen(true);
	};

	const onContinue = () => {
		if (!actions) return;
		setContinued(true);
		if (actions.restartAndContinue) {
			void actions.restartAndContinue().then((restarted) => {
				if (!restarted) setContinued(false);
			});
			return;
		}
		actions.continueTask();
	};

	let phase: PluginConnectPhase = "needed";
	if (continued) phase = "continued";
	else if (healthy) phase = "connected";
	else if (waiting) phase = "waiting";

	return (
		<>
			<PluginConnectCardView
				canContinue={Boolean(actions) && waiting && !actions?.blocked}
				displayName={displayName}
				onConnect={onConnect}
				onContinue={onContinue}
				phase={phase}
				request={request}
			/>
			<ConnectConnectorDialog
				connectOnly
				icon={<PluginIcon className="size-10" pluginName={request.plugin} />}
				onConnected={onConnected}
				onOpenChange={setDialogOpen}
				slug={dialogOpen ? request.connector : null}
			/>
		</>
	);
}
