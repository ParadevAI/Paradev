import { useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { useCallback, useRef, useState } from "react";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { CommandTerminal } from "renderer/routes/_authenticated/components/CommandTerminal";
import {
	CHATGPT_SECURITY_SETTINGS,
	useChatgptDeviceSignIn,
} from "renderer/routes/_authenticated/hooks/useChatgptDeviceSignIn";
import { useCloudAccountAgents } from "renderer/routes/_authenticated/hooks/useCloudAccountAgents";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import {
	extractSetupToken,
	SETUP_TOKEN_COMMAND,
} from "renderer/routes/_authenticated/utils/extractSetupToken";
import type { AddedAgentAccount } from "../../types";
import { AgentAccountAdd } from "./components/AgentAccountAdd";
import { AgentAccountList } from "./components/AgentAccountList";
import { ClaudeSignInPanel } from "./components/ClaudeSignInPanel";
import { DeviceCodePanel } from "./components/DeviceCodePanel";
import type { AgentAccountMethod } from "./types";

type SignIn = "claude" | "chatgpt";
type NewAccount = { token: string } | { key: string };

interface AgentAccountStepProps {
	agentId: string;
	/** The only step in the modal, so the list carries the modal's title. */
	standalone: boolean;
	onAccountAdded: (account: AddedAgentAccount) => void;
	onContinue: () => void;
}

export function AgentAccountStep({
	agentId,
	standalone,
	onAccountAdded,
	onContinue,
}: AgentAccountStepProps) {
	const { t } = useLingui();
	const { agents, invalidate } = useCloudAccountAgents();
	const { activeHostUrl } = useLocalHostService();
	const [openAgentId, setOpenAgentId] = useState<string | null>(null);
	const [signIn, setSignIn] = useState<SignIn | null>(null);
	const [terminalAttempt, setTerminalAttempt] = useState(0);
	const [isSaving, setIsSaving] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const method = useRef<AgentAccountMethod>("api-key");

	const closeAgent = useCallback(() => {
		setOpenAgentId(null);
		setSignIn(null);
		setError(null);
	}, []);

	const saveAndClose = async (account: NewAccount) => {
		if (!activeHostUrl) return;
		setIsSaving(true);
		setError(null);
		try {
			const router = getHostServiceClientByUrl(activeHostUrl).agentRouter;
			if ("token" in account) await router.addClaudeToken.mutate(account);
			else
				await router.addApiKey.mutate({
					agent:
						openAgentId === "claude" || openAgentId === "agy"
							? openAgentId
							: "codex",
					key: account.key,
				});
			await invalidate();
			if (openAgentId) {
				onAccountAdded({ agent: openAgentId, method: method.current });
			}
			closeAgent();
		} catch (cause) {
			setSignIn(null);
			setError(errorMessage(cause));
		} finally {
			setIsSaving(false);
		}
	};

	const chatgpt = useChatgptDeviceSignIn({
		hostUrl: activeHostUrl,
		enabled: signIn === "chatgpt",
		onConnected: () => {
			void invalidate();
			if (openAgentId) {
				onAccountAdded({ agent: openAgentId, method: "chatgpt-sign-in" });
			}
			closeAgent();
		},
	});

	const submit = (picked: AgentAccountMethod, value: string) => {
		setError(null);
		method.current = picked;
		switch (picked) {
			case "api-key":
				void saveAndClose({ key: value });
				return;
			case "setup-token":
				void saveAndClose({ token: extractSetupToken(value) ?? value });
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
			void saveAndClose({ token });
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
				onRestart={chatgpt.restart}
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
