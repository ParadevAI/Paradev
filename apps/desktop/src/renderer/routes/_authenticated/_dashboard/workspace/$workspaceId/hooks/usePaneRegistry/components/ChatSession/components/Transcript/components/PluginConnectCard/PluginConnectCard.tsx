import type { PluginConnectRequest } from "@superset/shared/plugins/connect-request";
import {
	type ReactNode,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import { ConnectConnectorDialog } from "renderer/components/ConnectorSection/components/ConnectConnectorDialog";
import { useConnector } from "renderer/components/ConnectorSection/hooks/useConnector";
import { PluginIcon } from "renderer/components/PluginIcon";
import { usePluginCatalog } from "renderer/hooks/usePluginCatalog";
import { useTurnFailureActions } from "../../../../providers/TurnFailureActionsProvider";
import { useTranscriptPlugins } from "../../providers/TranscriptPluginsProvider";
import type { PluginConnectCall } from "../../utils/pluginConnectCall";
import {
	PluginConnectCardView,
	type PluginConnectPhase,
} from "./components/PluginConnectCardView";
import { catalogPlugin } from "./utils/catalogPlugin";
import { inferConnectRequest } from "./utils/inferConnectRequest";
import { requestSatisfied } from "./utils/requestSatisfied";

export function PluginConnectCard({
	call,
	fallback,
}: {
	call: PluginConnectCall;
	fallback: ReactNode;
}) {
	const { plugins: catalog, isLoading: catalogLoading } = usePluginCatalog();
	const transcriptPlugins = useTranscriptPlugins();
	const pluginName = call.request?.plugin ?? call.server;
	const entry = catalogPlugin(catalog, pluginName);
	const slug = call.request?.connector ?? entry?.connector ?? null;
	const actions = useTurnFailureActions();
	const restartAndContinue = actions?.restartAndContinue;
	const [startedHere, setStartedHere] = useState(false);
	const [dialogOpen, setDialogOpen] = useState(false);
	const [continued, setContinued] = useState(false);
	const { connector, connections, isPending, openOAuth } = useConnector(
		slug ?? "",
	);
	const loaded = Boolean(slug) && !isPending;
	const connectorLabel =
		call.request?.connectorLabel ?? connector?.displayName ?? pluginName;
	const displayName =
		entry?.interface.displayName ??
		transcriptPlugins.find((plugin) => plugin.name === pluginName)
			?.displayName ??
		connectorLabel;

	const [inferred, setInferred] = useState<PluginConnectRequest | null>(null);
	const request = call.request ?? inferred;
	useEffect(() => {
		if (call.request || inferred || !slug || !loaded) return;
		setInferred(
			inferConnectRequest({
				plugin: entry?.name ?? pluginName,
				connector: slug,
				connectorLabel,
				connections,
			}),
		);
	}, [
		call.request,
		inferred,
		slug,
		loaded,
		entry?.name,
		pluginName,
		connectorLabel,
		connections,
	]);

	const satisfied =
		loaded && request ? requestSatisfied(request, connections) : false;
	const [initiallySatisfied, setInitiallySatisfied] = useState<boolean | null>(
		null,
	);
	useEffect(() => {
		if (loaded && request && initiallySatisfied === null) {
			setInitiallySatisfied(satisfied);
		}
	}, [loaded, request, satisfied, initiallySatisfied]);
	const becameSatisfied = satisfied && initiallySatisfied === false;

	const methods = connector?.methods ?? [];
	const [onlyMethod] = methods;
	const browserOnly =
		methods.length === 1 && onlyMethod && onlyMethod.type !== "api_key";

	const onConnect = () => {
		setStartedHere(true);
		if (browserOnly) openOAuth(onlyMethod.type, entry?.name);
		else setDialogOpen(true);
	};

	const onDialogOpenChange = (open: boolean) => {
		setDialogOpen(open);
		if (!open && !satisfied) setStartedHere(false);
	};

	const onContinue = useCallback(() => {
		if (!restartAndContinue) return;
		setContinued(true);
		void restartAndContinue().then((restarted) => {
			if (!restarted) setContinued(false);
		});
	}, [restartAndContinue]);

	const canContinue =
		becameSatisfied && Boolean(restartAndContinue) && !actions?.blocked;
	const autoContinued = useRef(false);
	useEffect(() => {
		if (!startedHere || !becameSatisfied || autoContinued.current) return;
		autoContinued.current = true;
		if (canContinue) onContinue();
	}, [startedHere, becameSatisfied, canContinue, onContinue]);

	if (!slug) return catalogLoading ? null : fallback;
	if (!request || initiallySatisfied === null) return null;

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
				onOpenChange={onDialogOpenChange}
				slug={dialogOpen && !satisfied ? slug : null}
			/>
		</>
	);
}
