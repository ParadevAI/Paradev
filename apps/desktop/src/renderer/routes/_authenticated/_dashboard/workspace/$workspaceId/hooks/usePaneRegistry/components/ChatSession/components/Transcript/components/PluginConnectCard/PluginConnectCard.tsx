import type { PluginConnectRequest } from "@superset/shared/plugins/connect-request";
import { useNavigate } from "@tanstack/react-router";
import {
	type ReactNode,
	useCallback,
	useEffect,
	useMemo,
	useState,
} from "react";
import { ConnectConnectorDialog } from "renderer/components/ConnectorSection/components/ConnectConnectorDialog";
import { useConnector } from "renderer/components/ConnectorSection/hooks/useConnector";
import { useDisconnectingConnectionIds } from "renderer/components/ConnectorSection/hooks/useDisconnectingConnectionIds";
import { PluginIcon } from "renderer/components/PluginIcon";
import { usePluginCatalog } from "renderer/hooks/usePluginCatalog";
import { usePluginMutations } from "renderer/routes/_authenticated/_dashboard/hooks/usePluginMutations";
import { useTurnFailureActions } from "../../../../providers/TurnFailureActionsProvider";
import { useTranscriptHarness } from "../../providers/TranscriptHarnessProvider";
import { useTranscriptPlugins } from "../../providers/TranscriptPluginsProvider";
import type { PluginConnectCall } from "../../utils/pluginConnectCall";
import { pluginForMcpServer } from "../../utils/pluginForMcpServer";
import {
	type PluginCardRequest,
	PluginConnectCardView,
	type PluginConnectPhase,
	type PluginConnectStep,
} from "./components/PluginConnectCardView";
import { useAutoContinue } from "./hooks/useAutoContinue";
import type { useConnectionProgress } from "./hooks/useConnectionProgress";
import { continuation } from "./utils/continuation";
import { inferConnectRequest } from "./utils/inferConnectRequest";
import { metAfterRequest } from "./utils/metAfterRequest";
import { permissionRequest } from "./utils/permissionRequest";
import { requestSatisfied } from "./utils/requestSatisfied";

const SETUP_REASONS = new Set<PluginConnectRequest["reason"]>([
	"not_installed",
	"disabled",
]);

export function PluginConnectCard({
	progress,
	resolvedMarketplace,
	call,
	fallback,
	latest,
}: {
	call: PluginConnectCall;
	progress: ReturnType<typeof useConnectionProgress>;
	resolvedMarketplace?: string;
	fallback: ReactNode;
	/** Nothing from the user came after the call. */
	latest: boolean;
}) {
	const { plugins: catalog, isLoading: catalogLoading } = usePluginCatalog({
		allMarketplaces: true,
	});
	const transcriptPlugins = useTranscriptPlugins();
	const harness = useTranscriptHarness();
	const navigate = useNavigate();
	const { permission } = call;
	const pluginName = call.request?.plugin ?? call.server;
	const marketplace = call.request?.marketplace ?? resolvedMarketplace;
	const entry = pluginForMcpServer(
		marketplace
			? catalog.filter((plugin) => plugin.marketplace === marketplace)
			: catalog,
		pluginName,
		harness,
	);
	const setup = Boolean(call.request && SETUP_REASONS.has(call.request.reason));
	const slug = call.request?.connector ?? entry?.connector ?? null;
	const actions = useTurnFailureActions();
	const restartAndContinue = actions?.restartAndContinue;
	const continueTask = actions?.continueTask;
	const { install } = usePluginMutations();
	const {
		startedHere,
		setStartedHere,
		continued,
		setContinued,
		inferred,
		setInferred,
		initiallySatisfied,
		setInitiallySatisfied,
	} = progress;
	const [installing, setInstalling] = useState(false);
	const [dialogOpen, setDialogOpen] = useState(false);
	const { connector, connections, isPending, openOAuth } = useConnector(
		slug ?? "",
	);
	const disconnecting = useDisconnectingConnectionIds();
	const loaded = !catalogLoading && (!slug || !isPending);
	const connectorLabel =
		call.request?.connectorLabel ?? connector?.displayName ?? pluginName;
	const displayName =
		entry?.interface.displayName ??
		transcriptPlugins.find(
			(plugin) =>
				plugin.name === pluginName &&
				(!marketplace || plugin.marketplace === marketplace),
		)?.displayName ??
		connectorLabel;

	const missing = useMemo(
		() =>
			permission && entry?.installed && slug && loaded
				? permissionRequest({
						plugin: entry.name,
						connector: slug,
						connectorLabel,
						connections,
						permission,
					})
				: null,
		[
			permission,
			entry?.installed,
			entry?.name,
			slug,
			loaded,
			connectorLabel,
			connections,
		],
	);
	const request: PluginCardRequest | null = permission
		? missing
		: (call.request ?? inferred);
	useEffect(() => {
		if (call.request || permission || inferred || !slug || !loaded) return;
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
		permission,
		inferred,
		slug,
		loaded,
		entry?.name,
		pluginName,
		connectorLabel,
		connections,
		setInferred,
	]);

	const installed = !setup || Boolean(entry?.installed);
	const connected =
		!slug ||
		(request ? requestSatisfied(request, connections, disconnecting) : false);
	const satisfied = loaded && installed && connected;
	useEffect(() => {
		if (loaded && request && initiallySatisfied === null) {
			setInitiallySatisfied(satisfied);
		}
	}, [loaded, request, satisfied, initiallySatisfied, setInitiallySatisfied]);
	const becameSatisfied =
		request !== null &&
		metAfterRequest({
			request,
			satisfied,
			sawUnmet: initiallySatisfied === false,
		});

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

	const how = request ? continuation(request, connections, latest) : null;
	const goOn = how === "send" ? continueTask : how && restartAndContinue;
	const onContinue = useCallback(() => {
		if (!goOn) return;
		setContinued(true);
		const started: unknown = goOn();
		void Promise.resolve(started).then((restarted) => {
			if (restarted === false) setContinued(false);
		});
	}, [goOn, setContinued]);

	const canContinue = becameSatisfied && Boolean(goOn) && !actions?.blocked;
	useAutoContinue({
		startedHere,
		latest,
		canContinue: canContinue && !continued,
		onContinue,
	});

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
				onOpenSettings={
					entry && request.reason !== "not_installed"
						? () =>
								void navigate({
									to: "/plugins/$pluginName",
									params: { pluginName: entry.name },
									search: { marketplace: entry.marketplace },
								})
						: undefined
				}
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
