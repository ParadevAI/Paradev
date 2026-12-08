import { useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { useCallback, useState } from "react";
import { CommandTerminal } from "renderer/routes/_authenticated/components/CommandTerminal";
import {
	type SaveCredentialInput,
	useAgentCredential,
} from "renderer/routes/_authenticated/hooks/useAgentCredential";
import {
	CHATGPT_SECURITY_SETTINGS,
	useChatgptDeviceSignIn,
} from "renderer/routes/_authenticated/hooks/useChatgptDeviceSignIn";
import { useCloudAccountAgents } from "renderer/routes/_authenticated/hooks/useCloudAccountAgents";
import {
	extractSetupToken,
	SETUP_TOKEN_COMMAND,
} from "renderer/routes/_authenticated/utils/extractSetupToken";
import { AgentAccountAdd } from "./components/AgentAccountAdd";
import { AgentAccountList } from "./components/AgentAccountList";
import { ClaudeSignInPanel } from "./components/ClaudeSignInPanel";
import { DeviceCodePanel } from "./components/DeviceCodePanel";
import type { AgentAccountMethod } from "./types";

type SignIn = "claude" | "chatgpt";

interface AgentAccountStepProps {
	agentId: string;
	/** The only step in the modal, so the list carries the modal's title. */
	standalone: boolean;
	onContinue: () => void;
}

export function AgentAccountStep({
	agentId,
	standalone,
	onContinue,
}: AgentAccountStepProps) {
	const { t } = useLingui();
	const { agents } = useCloudAccountAgents();
	const [openAgentId, setOpenAgentId] = useState<string | null>(null);
	const [signIn, setSignIn] = useState<SignIn | null>(null);
	const [terminalAttempt, setTerminalAttempt] = useState(0);
	const [isSaving, setIsSaving] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const credential = useAgentCredential(openAgentId ?? "", {
		enabled: openAgentId !== null,
	});
	const markSignedIn = credential.signedIn;

	const closeAgent = useCallback(() => {
		setOpenAgentId(null);
		setSignIn(null);
		setError(null);
	}, []);

	const saveAndClose = async (input: SaveCredentialInput) => {
		setIsSaving(true);
		setError(null);
		try {
			await credential.save(input);
			closeAgent();
		} catch (cause) {
			setSignIn(null);
			setError(errorMessage(cause));
		} finally {
			setIsSaving(false);
		}
	};

	const chatgpt = useChatgptDeviceSignIn({
		enabled: signIn === "chatgpt",
		onConnected: () => {
			void markSignedIn();
			closeAgent();
		},
	});

	const submit = (method: AgentAccountMethod, value: string) => {
		setError(null);
		switch (method) {
			case "api-key":
				void saveAndClose({ kind: "api_key", value });
				return;
			case "setup-token":
				void saveAndClose({
					kind: "subscription",
					value: extractSetupToken(value) ?? value,
				});
				return;
			case "claude-sign-in":
				setTerminalAttempt((attempt) => attempt + 1);
				setSignIn("claude");
				return;
			case "chatgpt-sign-in":
				setSignIn("chatgpt");
				return;
		}
	};

	const handleSetupTokenExit = (exitCode: number | null, screen: string) => {
		const token = extractSetupToken(screen);
		if (exitCode === 0 && token) {
			void saveAndClose({ kind: "subscription", value: token });
			return;
		}
		setSignIn(null);
		setError(t({ message: "No token found. Try again." }));
	};

	const openAgent = agents.find((agent) => agent.id === openAgentId);
	if (!openAgent) {
		return (
			<AgentAccountList
				agents={agents}
				pickedAgentId={agentId}
				onContinue={onContinue}
				onOpenAgent={setOpenAgentId}
				standalone={standalone}
			/>
		);
	}

	const panel =
		signIn === "claude" ? (
			<ClaudeSignInPanel
				agentLabel={openAgent.label}
				terminal={
					<CommandTerminal
						command={SETUP_TOKEN_COMMAND}
						key={terminalAttempt}
						onExit={handleSetupTokenExit}
					/>
				}
			/>
		) : signIn === "chatgpt" ? (
			<DeviceCodePanel
				failure={chatgpt.failure}
				onOpenChatgptSettings={() =>
					window.open(CHATGPT_SECURITY_SETTINGS, "_blank")
				}
				onOpenSignInPage={() => {
					if (chatgpt.code) window.open(chatgpt.code.verificationUrl, "_blank");
				}}
				onRestart={() => void chatgpt.restart()}
				userCode={chatgpt.code?.userCode ?? null}
			/>
		) : null;

	return (
		<AgentAccountAdd
			agent={openAgent}
			error={error}
			isSaving={isSaving}
			key={openAgent.id}
			onBack={() => {
				if (signIn) {
					setSignIn(null);
					return;
				}
				closeAgent();
			}}
			onSubmit={submit}
			panel={panel}
		/>
	);
}
