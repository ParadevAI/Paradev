import type { PluginConnectRequest } from "@superset/shared/plugins/connect-request";
import { useCallback, useEffect, useRef, useState } from "react";
import { ConnectConnectorDialog } from "renderer/components/ConnectorSection/components/ConnectConnectorDialog";
import { useConnector } from "renderer/components/ConnectorSection/hooks/useConnector";
import { PluginIcon } from "renderer/components/PluginIcon";
import { useTurnFailureActions } from "../../../../providers/TurnFailureActionsProvider";
import { useTranscriptPlugins } from "../../providers/TranscriptPluginsProvider";
import {
	PluginConnectCardView,
	type PluginConnectPhase,
} from "./components/PluginConnectCardView";
import { requestSatisfied } from "./utils/requestSatisfied";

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
	const restartAndContinue = actions?.restartAndContinue;
	const [startedHere, setStartedHere] = useState(false);
	const [dialogOpen, setDialogOpen] = useState(false);
	const [continued, setContinued] = useState(false);
	const { connector, connections, openOAuth } = useConnector(request.connector);
	const satisfied = requestSatisfied(request, connections);

	const methods = connector?.methods ?? [];
	const [onlyMethod] = methods;
	const browserOnly =
		methods.length === 1 && onlyMethod && onlyMethod.type !== "api_key";

	const onConnect = () => {
		setStartedHere(true);
		if (browserOnly) openOAuth(onlyMethod.type);
		else setDialogOpen(true);
	};

	const onContinue = useCallback(() => {
		if (!restartAndContinue) return;
		setContinued(true);
		void restartAndContinue().then((restarted) => {
			if (!restarted) setContinued(false);
		});
	}, [restartAndContinue]);

	const canContinue =
		startedHere && Boolean(restartAndContinue) && !actions?.blocked;
	const autoContinued = useRef(false);
	useEffect(() => {
		if (!satisfied || !canContinue || autoContinued.current) return;
		autoContinued.current = true;
		onContinue();
	}, [satisfied, canContinue, onContinue]);

	let phase: PluginConnectPhase = "needed";
	if (continued) phase = "continued";
	else if (satisfied) phase = "connected";
	else if (startedHere) phase = "waiting";

	return (
		<>
			<PluginConnectCardView
				canContinue={canContinue}
				displayName={displayName}
				onConnect={onConnect}
				onContinue={onContinue}
				phase={phase}
				request={request}
			/>
			<ConnectConnectorDialog
				connectOnly
				icon={<PluginIcon className="size-10" pluginName={request.plugin} />}
				onOpenChange={setDialogOpen}
				slug={dialogOpen && !satisfied ? request.connector : null}
			/>
		</>
	);
}
