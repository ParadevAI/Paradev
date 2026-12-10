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
import { usePluginMutations } from "renderer/routes/_authenticated/_dashboard/hooks/usePluginMutations";
import { useTurnFailureActions } from "../../../../providers/TurnFailureActionsProvider";
import { useTranscriptPlugins } from "../../providers/TranscriptPluginsProvider";
import type { PluginConnectCall } from "../../utils/pluginConnectCall";
import {
	PluginConnectCardView,
	type PluginConnectPhase,
	type PluginConnectStep,
} from "./components/PluginConnectCardView";
import { catalogPlugin } from "./utils/catalogPlugin";
import { inferConnectRequest } from "./utils/inferConnectRequest";
import { requestSatisfied } from "./utils/requestSatisfied";

const SETUP_REASONS = new Set<PluginConnectRequest["reason"]>([
	"not_installed",
	"disabled",
]);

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
	const marketplace = call.request?.marketplace;
	const entry =
		(marketplace &&
			catalog.find(
				(plugin) =>
					plugin.name === pluginName && plugin.marketplace === marketplace,
			)) ||
		catalogPlugin(catalog, pluginName);
	const setup = Boolean(call.request && SETUP_REASONS.has(call.request.reason));
	const slug = call.request?.connector ?? entry?.connector ?? null;
	const actions = useTurnFailureActions();
	const restartAndContinue = actions?.restartAndContinue;
	const { install } = usePluginMutations();
	const [startedHere, setStartedHere] = useState(false);
	const [installing, setInstalling] = useState(false);
	const [dialogOpen, setDialogOpen] = useState(false);
	const [continued, setContinued] = useState(false);
	const { connector, connections, isPending, openOAuth } = useConnector(
		slug ?? "",
	);
	const loaded = !catalogLoading && (!slug || !isPending);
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

	const installed = !setup || Boolean(entry?.installed);
	const connected =
		!slug || (request ? requestSatisfied(request, connections) : false);
	const satisfied = loaded && installed && connected;
	const [initiallySatisfied, setInitiallySatisfied] = useState<boolean | null>(
		null,
	);
	useEffect(() => {
		if (loaded && request && initiallySatisfied === null) {
			setInitiallySatisfied(satisfied);
		}
	}, [loaded, request, satisfied, initiallySatisfied]);
	const becameSatisfied = satisfied && initiallySatisfied === false;

	let step: PluginConnectStep = "connect";
	if (!installed) {
		step = call.request?.reason === "disabled" ? "turn_on" : "install";
	}

	const methods = connector?.methods ?? [];
	const [onlyMethod] = methods;
	const browserOnly =
		methods.length === 1 && onlyMethod && onlyMethod.type !== "api_key";

	const signIn = () => {
		if (browserOnly) openOAuth(onlyMethod.type, entry?.name ?? pluginName);
		else setDialogOpen(true);
	};

	const onConnect = async () => {
		setStartedHere(true);
		if (installed) {
			signIn();
			return;
		}
		setInstalling(true);
		const done = await install(pluginName, marketplace, {
			disabled: call.request?.reason === "disabled",
		}).catch(() => false);
		setInstalling(false);
		if (!done) {
			setStartedHere(false);
			return;
		}
		if (slug && !connected) signIn();
	};

	const onDialogOpenChange = (open: boolean) => {
		setDialogOpen(open);
		if (!open && !connected) setStartedHere(false);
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

	if (!request) return !slug && !catalogLoading ? fallback : null;
	if (initiallySatisfied === null) return null;

	let phase: PluginConnectPhase = "needed";
	if (continued) phase = "continued";
	else if (satisfied) phase = "connected";
	else if (startedHere || installing) phase = "waiting";

	return (
		<>
			<PluginConnectCardView
				canContinue={canContinue}
				displayName={displayName}
				onConnect={() => void onConnect()}
				onContinue={onContinue}
				phase={phase}
				request={request}
				step={step}
			/>
			{slug && (
				<ConnectConnectorDialog
					connectOnly
					icon={<PluginIcon className="size-10" pluginName={request.plugin} />}
					onOpenChange={onDialogOpenChange}
					slug={dialogOpen && !connected ? slug : null}
				/>
			)}
		</>
	);
}
