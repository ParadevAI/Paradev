import { Trans, useLingui } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import { useState } from "react";
import { AgentIcon } from "renderer/components/AgentIcon";
import { electronTrpc } from "renderer/lib/electron-trpc";
import {
	CODING_AGENT_NAMES,
	type CodingAgentId,
	CodingAgentSetup,
	type CodingAgentSetupStep,
	useAgentInstallRunning,
	useAgentSignInState,
} from "renderer/routes/_authenticated/components/CodingAgentSetup";
import { SetupRow } from "../SetupRow";

interface CodingAgentSetupRowProps {
	agent: CodingAgentId;
}

export function CodingAgentSetupRow({ agent }: CodingAgentSetupRowProps) {
	const { t } = useLingui();
	const [pickedStep, setStep] = useState<CodingAgentSetupStep | null>(null);
	const installRunning = useAgentInstallRunning(agent);
	const step = pickedStep ?? (installRunning ? "install" : null);
	const { data: status } = electronTrpc.codingAgents.status.useQuery(
		{ agent },
		{ refetchOnWindowFocus: "always" },
	);
	const installed = status?.installed === true;
	const signIn = useAgentSignInState(agent, status);
	const signedIn = installed && signIn.signedIn === true;
	const checking = installed && signIn.signedIn === null && signIn.isLoading;
	const account = signIn.account;

	const signedOutDetail = {
		claude: t`Installed · sign in with your Claude account`,
		codex: t`Installed · sign in with your ChatGPT account`,
		grok: t`Installed · sign in with your Grok account`,
	}[agent];
	const detail =
		!status || checking
			? t`Checking…`
			: step === "install"
				? t`Installing… Nothing else on your Mac changes.`
				: signedIn
					? signIn.viaRouter
						? t`Signed in through Paradev as ${account}`
						: account
							? t`Signed in as ${account}`
							: t`Signed in`
					: installed
						? signedOutDetail
						: t`Not installed · runs your chats and tasks`;

	return (
		<SetupRow
			icon={<AgentIcon presetId={agent} className="size-4" />}
			title={CODING_AGENT_NAMES[agent]}
			detail={detail}
			done={signedIn}
			actions={
				status &&
				!checking &&
				step === null &&
				(installed ? (
					<Button size="sm" onClick={() => setStep("sign-in")}>
						<Trans>Sign in</Trans>
					</Button>
				) : (
					<Button size="sm" onClick={() => setStep("install")}>
						<Trans>Install</Trans>
					</Button>
				))
			}
			footer={
				step && (
					<CodingAgentSetup
						agent={agent}
						step={step}
						onInstalled={() => setStep(null)}
						onSignedIn={() => setStep(null)}
						onCancel={() => setStep(null)}
					/>
				)
			}
		/>
	);
}
