import { useLingui } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";
import { useHostPdevUsage } from "renderer/hooks/host-service/useHostAgentRouter";
import { useTerminalAgentBinding } from "renderer/hooks/host-service/useTerminalAgentBindings";
import { useWorkspaceHostUrl } from "renderer/hooks/host-service/useWorkspaceHostUrl";
import { useNow } from "renderer/hooks/useNow";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { useAgentAccounts } from "renderer/routes/_authenticated/hooks/useAgentAccounts";
import {
	agentAccountName,
	routedAgentAccount,
} from "renderer/routes/_authenticated/utils/agentAccounts";
import { pdevUsageAccount } from "renderer/utils/usage/pdevUsageAccount";
import { getAccountUsageState } from "./utils/getAccountUsageState";
import { getPdevUsageState } from "./utils/getPdevUsageState";

export function useAccountUsage(workspaceId: string, terminalId: string) {
	const { t } = useLingui();
	const binding = useTerminalAgentBinding(workspaceId, terminalId);
	const hostUrl = useWorkspaceHostUrl(workspaceId);
	const supported =
		binding?.agentId === "claude" || binding?.agentId === "codex";
	const isPdev = binding?.agentId === "pdev";
	const pdev = useHostPdevUsage(
		isPdev ? hostUrl : null,
		binding?.agentSessionId ?? null,
	);
	const {
		accounts,
		quotaQuery: quota,
		routerQuery,
	} = useAgentAccounts(binding && supported ? hostUrl : null);
	const routed =
		binding && supported
			? routedAgentAccount(binding.agentId, accounts, routerQuery.data)
			: undefined;
	const identity = useQuery({
		queryKey: [
			"session-usage-account",
			hostUrl,
			workspaceId,
			terminalId,
			binding?.startedAt,
			binding?.agentSessionId,
			binding?.launchId,
		],
		enabled: !!hostUrl && !!binding && supported,
		queryFn: () =>
			hostUrl && binding
				? getHostServiceClientByUrl(hostUrl).usage.sessionAccount.query({
						workspaceId,
						terminalId,
						startedAt: binding.startedAt,
					})
				: null,
		staleTime: 30_000,
		refetchInterval: 30_000,
	});
	const now = useNow(30_000);
	const login = getAccountUsageState({
		supported,
		identity: identity.isError ? null : identity.data,
		routed,
		accounts,
		logins: quota.data ?? [],
		loading:
			supported &&
			(identity.isPending || quota.isPending || routerQuery.isPending),
		failed: routed && !routed.login ? routerQuery.isError : quota.isError,
		now: now.getTime(),
	});
	const { account, state, tightest } = isPdev
		? getPdevUsageState({
				account: pdev.data ? pdevUsageAccount(pdev.data) : undefined,
				loading: pdev.isPending,
				failed: pdev.isError,
			})
		: login;
	const runsOn =
		isPdev || login.state === "loading" || !login.account
			? undefined
			: {
					managed: routed !== undefined,
					name: agentAccountName(login.account) ?? undefined,
				};
	const status =
		state === "loading"
			? t({ message: "Reading usage…" })
			: state === "api"
				? t({ message: "API billing" })
				: state === "unverified"
					? t({ message: "Login unverified" })
					: state === "stale"
						? t({ message: "Usage is out of date" })
						: state === "unavailable"
							? t({ message: "Usage unavailable." })
							: null;
	return {
		account,
		binding,
		hostUrl,
		now,
		pdevSession: isPdev ? (pdev.data?.session ?? null) : null,
		runsOn,
		state,
		status,
		tightest,
	};
}
