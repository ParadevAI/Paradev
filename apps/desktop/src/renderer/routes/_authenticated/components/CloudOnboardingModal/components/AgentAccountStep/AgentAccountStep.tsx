import { useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import {
	CHATGPT_SECURITY_SETTINGS,
	SETUP_TOKEN_COMMAND,
} from "@superset/shared/agent-credentials";
import { useCallback, useEffect, useRef, useState } from "react";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { CommandTerminal } from "renderer/routes/_authenticated/components/CommandTerminal";
import { useChatgptDeviceSignIn } from "renderer/routes/_authenticated/hooks/useChatgptDeviceSignIn";
import {
	isCloudAgentReady,
	useCloudAccountAgents,
} from "renderer/routes/_authenticated/hooks/useCloudAccountAgents";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";
import { extractSetupToken } from "renderer/routes/_authenticated/utils/extractSetupToken";
import { extractSignInUrl } from "renderer/routes/_authenticated/utils/extractSignInUrl";
import type { AddedAgentAccount } from "../../types";
import { AgentAccountAdd } from "./components/AgentAccountAdd";
import { AgentAccountList } from "./components/AgentAccountList";
import { ClaudeSignInPanel } from "./components/ClaudeSignInPanel";
import { DeviceCodePanel } from "./components/DeviceCodePanel";
import type { AgentAccountMethod } from "./types";

type SignIn = "claude" | "chatgpt";
type NewAccount = { token: string } | { key: string };

interface AgentAccountStepProps {
	/** The agent picked for a held send, which must be set up to continue. Null when nothing is sent: any added agent will do. */
	agentId: string | null;
	onAccountAdded: (account: AddedAgentAccount) => void;
	onContinue: () => void;
	/** Leaves onboarding that the app opened on its own. */
	onSkip?: () => void;
}

export function AgentAccountStep({
	agentId,
	onAccountAdded,
	onContinue,
	onSkip,
}: AgentAccountStepProps) {
	const { t } = useLingui();
	const {
		agents,
		isError: loadFailed,
		error: loadError,
		invalidate,
	} = useCloudAccountAgents();
	const { activeHostUrl } = useLocalHostService();
	const [openAgentId, setOpenAgentId] = useState<string | null>(() => {
		if (loadFailed || agentId === null) return null;
		const picked = agents.find((agent) => agent.id === agentId);
		return picked && !isCloudAgentReady(picked) ? picked.id : null;
	});
	const [signInUrl, setSignInUrl] = useState<string | null>(null);
	const terminalOutput = useRef("");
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

	const mounted = useRef(true);
	useEffect(
		() => () => {
			mounted.current = false;
		},
		[],
	);

	const accountSaved = (agent: string, picked: AgentAccountMethod) => {
		if (!mounted.current) return;
		onAccountAdded({ agent, method: picked });
		if (agent === agentId) {
			onContinue();
			return;
		}
		closeAgent();
	};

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
			if (openAgentId) accountSaved(openAgentId, method.current);
			else closeAgent();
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
		onConnected: async () => {
			await invalidate();
			if (openAgentId) accountSaved(openAgentId, "chatgpt-sign-in");
			else closeAgent();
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
				terminalOutput.current = "";
				setSignInUrl(null);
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
				loadError={
					loadFailed
						? loadError
							? errorMessage(loadError)
							: t({
									message: "The host service on this computer is not running.",
								})
						: null
				}
				pickedAgentId={agentId}
				onContinue={onContinue}
				onSkip={onSkip}
				onOpenAgent={setOpenAgentId}
				onRetry={() => void invalidate()}
			/>
		);
	}

	const panel =
		signIn === "claude" ? (
			<ClaudeSignInPanel
				agentLabel={openAgent.label}
				onOpenSignInUrl={() => {
					if (signInUrl) window.open(signInUrl, "_blank");
				}}
				signInUrl={signInUrl}
				terminal={
					<CommandTerminal
						command={SETUP_TOKEN_COMMAND}
						key={terminalAttempt}
						onExit={handleSetupTokenExit}
						onOutput={(data) => {
							terminalOutput.current += data;
							const url = extractSignInUrl(terminalOutput.current);
							if (url && url !== signInUrl) setSignInUrl(url);
						}}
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
			onSkip={onSkip}
			onSubmit={submit}
			panel={panel}
			sendsOnSave={openAgent.id === agentId}
		/>
	);
}
