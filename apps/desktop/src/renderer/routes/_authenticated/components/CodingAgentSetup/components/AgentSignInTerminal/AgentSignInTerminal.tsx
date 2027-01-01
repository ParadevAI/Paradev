import { Trans } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import { Spinner } from "@superset/ui/spinner";
import { useEffect, useRef, useState } from "react";
import { electronTrpc } from "renderer/lib/electron-trpc";
import {
	type UsageLogins,
	useHostUsageLogins,
} from "renderer/routes/_authenticated/components/AgentAccounts/hooks/useHostUsageLogins";
import { findCompletedLogin } from "renderer/routes/_authenticated/components/AgentAccounts/utils/findCompletedLogin";
import { CommandTerminal } from "renderer/routes/_authenticated/components/CommandTerminal";
import { StepError } from "renderer/routes/_authenticated/components/StepError";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider/LocalHostServiceProvider";
import { CODING_AGENT_NAMES, type CodingAgentId } from "../../constants";
import { agentSignInCommand } from "./utils/agentSignInCommand";

interface AgentSignInTerminalProps {
	agent: CodingAgentId;
	onSignedIn: () => void;
	onRetry: () => void;
	onCancel: () => void;
}

export function AgentSignInTerminal({
	agent,
	onSignedIn,
	onRetry,
	onCancel,
}: AgentSignInTerminalProps) {
	const name = CODING_AGENT_NAMES[agent];
	const { activeHostUrl } = useLocalHostService();
	const [exitCode, setExitCode] = useState<number | null | undefined>(
		undefined,
	);
	const [found, setFound] = useState(false);
	const baselineRef = useRef<UsageLogins | null>(null);
	const relyOnExitCode = agent === "grok" || !activeHostUrl;
	const logins = useHostUsageLogins(activeHostUrl, !relyOnExitCode && !found);
	const binary = electronTrpc.codingAgents.status.useQuery({ agent });
	const onSignedInRef = useRef(onSignedIn);
	onSignedInRef.current = onSignedIn;

	useEffect(() => {
		if (found) return;
		if (relyOnExitCode) {
			if (exitCode === 0) {
				setFound(true);
				onSignedInRef.current();
			}
			return;
		}
		const current = logins.data;
		if (!current) return;
		if (!baselineRef.current) {
			baselineRef.current = current;
			return;
		}
		const login = findCompletedLogin({
			agent,
			credentialKind: "subscription",
			selection: null,
			baseline: baselineRef.current,
			current,
			commandSucceeded: exitCode === 0,
		});
		if (login) {
			setFound(true);
			onSignedInRef.current();
		}
	}, [agent, exitCode, found, logins.data, relyOnExitCode]);

	if (exitCode !== undefined && exitCode !== 0) {
		return (
			<StepError
				message={<Trans>Sign-in didn't finish.</Trans>}
				onRetry={onRetry}
				fallback={
					<Button type="button" size="sm" variant="ghost" onClick={onCancel}>
						<Trans>Cancel</Trans>
					</Button>
				}
			/>
		);
	}

	return (
		<div className="flex flex-col gap-2">
			<div className="flex items-center gap-2 text-xs text-muted-foreground">
				<Spinner className="size-3 shrink-0" />
				<span className="min-w-0 flex-1">
					<Trans>Sign in to {name} below. Your browser opens to finish.</Trans>
				</span>
				<Button type="button" size="sm" variant="ghost" onClick={onCancel}>
					<Trans>Cancel</Trans>
				</Button>
			</div>
			<div className="h-[200px] overflow-hidden rounded-md border p-2">
				{binary.isFetched && (logins.data || relyOnExitCode) ? (
					<CommandTerminal
						command={agentSignInCommand(agent, binary.data?.path ?? null)}
						onExit={async (code) => {
							if (agent === "grok" && code === 0) {
								const result = await binary.refetch();
								setExitCode(result.data?.grokSignedIn === false ? null : code);
								return;
							}
							setExitCode(code);
							if (!relyOnExitCode) void logins.refetch();
						}}
					/>
				) : null}
			</div>
		</div>
	);
}
