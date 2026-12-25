import { Trans } from "@lingui/react/macro";
import { type ReactNode, useState } from "react";
import { electronTrpc } from "renderer/lib/electron-trpc";
import {
	ToolInstallProgress,
	type ToolInstallProgressProps,
	useToolInstallState,
} from "renderer/routes/_authenticated/components/ToolInstallProgress";
import { AgentSignInTerminal } from "./components/AgentSignInTerminal";
import {
	CODING_AGENT_MANUAL_INSTALL_URLS,
	CODING_AGENT_NAMES,
	CODING_AGENT_VENDORS,
	type CodingAgentId,
} from "./constants";

export type CodingAgentSetupStep = "install" | "sign-in";

interface CodingAgentSetupProps {
	renderInstall?: (props: ToolInstallProgressProps) => ReactNode;
	agent: CodingAgentId;
	step: CodingAgentSetupStep;
	onInstalled: () => void;
	onSignedIn: () => void;
	onCancel: () => void;
}

function AgentInstall({
	renderInstall,
	agent,
	onInstalled,
	onCancelled,
	onRetry,
	onCheckAgain,
}: {
	agent: CodingAgentId;
	onInstalled: () => void;
	onCancelled: () => void;
	onRetry: () => void;
	onCheckAgain: () => Promise<boolean>;
	renderInstall: CodingAgentSetupProps["renderInstall"];
}) {
	const install = useToolInstallState({ onInstalled, onCancelled });
	const cancel = electronTrpc.codingAgents.cancelInstall.useMutation();
	electronTrpc.codingAgents.install.useSubscription(
		{ agent },
		{ onData: install.onData, onError: install.onError },
	);
	const props: ToolInstallProgressProps = {
		state: install.state,
		name: CODING_AGENT_NAMES[agent],
		vendor: CODING_AGENT_VENDORS[agent],
		manualInstall: {
			label: <Trans>Install it yourself</Trans>,
			url: CODING_AGENT_MANUAL_INSTALL_URLS[agent],
		},
		onRetry,
		onCheckAgain,
		onCancel: () => cancel.mutate({ agent }),
	};
	return renderInstall ? (
		renderInstall(props)
	) : (
		<ToolInstallProgress {...props} />
	);
}

/** The install or sign-in in progress for one agent, with its fallbacks. */
export function CodingAgentSetup({
	renderInstall,
	agent,
	step,
	onInstalled,
	onSignedIn,
	onCancel,
}: CodingAgentSetupProps) {
	const utils = electronTrpc.useUtils();
	const [attempt, setAttempt] = useState(0);

	const refresh = async () => {
		await utils.codingAgents.status.invalidate();
		return utils.codingAgents.status.fetch({ agent }).catch(() => null);
	};

	if (step === "install") {
		return (
			<AgentInstall
				renderInstall={renderInstall}
				key={attempt}
				agent={agent}
				onInstalled={() => void refresh().then(onInstalled)}
				onCancelled={onCancel}
				onRetry={() => setAttempt((prev) => prev + 1)}
				onCheckAgain={async () => {
					const next = await refresh();
					if (!next?.installed) return false;
					onInstalled();
					return true;
				}}
			/>
		);
	}

	return (
		<AgentSignInTerminal
			key={attempt}
			agent={agent}
			onSignedIn={onSignedIn}
			onRetry={() => setAttempt((prev) => prev + 1)}
			onCancel={onCancel}
		/>
	);
}
