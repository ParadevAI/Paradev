import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { toast } from "@superset/ui/sonner";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { getHostServiceClientByUrl } from "renderer/lib/host-service-client";
import { RestartAgentsDialog } from "../../components/RestartAgentsDialog";
import type { ManagedAgent } from "../../utils/visibleQuotaAgents";

type RunningAgents = Record<ManagedAgent, number>;

const NONE_RUNNING: RunningAgents = { claude: 0, codex: 0 };

const RUNNING_AGENTS_POLL_MS = 5_000;
const RESTART_OFFER_MS = 20_000;
const RESTART_OFFER_TOAST_ID = "restart-running-agents-offer";

export function runningAgentsQuery(hostUrl: string | null) {
	return {
		queryKey: ["host-running-agents", hostUrl] as const,
		queryFn: async (): Promise<RunningAgents> => {
			if (!hostUrl) return NONE_RUNNING;
			const { accountRestartCandidates } =
				getHostServiceClientByUrl(hostUrl).terminalAgents;
			const [claude, codex] = await Promise.all([
				accountRestartCandidates.query({
					provider: "claude",
					includeChats: true,
				}),
				accountRestartCandidates.query({
					provider: "codex",
					includeChats: true,
				}),
			]);
			return { claude: claude.length, codex: codex.length };
		},
	};
}

export function useRestartRunningAgents(hostUrl: string | null) {
	const { t } = useLingui();
	const queryClient = useQueryClient();
	const { data: running = NONE_RUNNING } = useQuery({
		...runningAgentsQuery(hostUrl),
		enabled: !!hostUrl,
		refetchInterval: RUNNING_AGENTS_POLL_MS,
	});
	const [asked, setAsked] = useState<{
		agents: readonly ManagedAgent[];
		count: number;
	} | null>(null);
	// The offer opens the dialog below, so it must not outlive this hook.
	const mounted = useRef(false);
	useEffect(() => {
		mounted.current = true;
		return () => {
			mounted.current = false;
			toast.dismiss(RESTART_OFFER_TOAST_ID);
		};
	}, []);
	const countOf = (agents: readonly ManagedAgent[]) =>
		agents.reduce((sum, agent) => sum + running[agent], 0);

	const restart = (agents: readonly ManagedAgent[]) => {
		if (!hostUrl) return;
		const { restartAccountSessions } =
			getHostServiceClientByUrl(hostUrl).terminalAgents;
		const restarting = (async () => {
			let restarted = 0;
			const failures: unknown[] = [];
			for (const provider of agents) {
				try {
					const { restartedTerminalIds, restartedChatSessionIds } =
						await restartAccountSessions.mutate({
							provider,
							includeChats: true,
						});
					// A host older than this change does not send the chat ids.
					restarted +=
						restartedTerminalIds.length +
						(restartedChatSessionIds ?? []).length;
				} catch (error) {
					failures.push(error);
				}
			}
			if (failures.length > 0 && failures.length === agents.length)
				throw failures[0];
			for (const error of failures) toast.error(errorMessage(error));
			return restarted;
		})();
		toast.promise(restarting, {
			loading: t({ message: "Restarting agents…" }),
			success: (restarted) => ({
				message: t({
					message: plural(restarted, {
						one: "Restarted # agent.",
						other: "Restarted # agents.",
					}),
				}),
				description:
					restarted > 0
						? t({ message: "Each session resumes where it left off." })
						: undefined,
			}),
			error: (error) => errorMessage(error),
		});
		const recount = () =>
			queryClient.invalidateQueries({
				queryKey: runningAgentsQuery(hostUrl).queryKey,
			});
		void restarting.then(recount, recount);
	};

	const ask = (agents: readonly ManagedAgent[], count = countOf(agents)) => {
		if (count > 0) setAsked({ agents, count });
	};
	const offer = (
		agents: readonly ManagedAgent[],
		runningCount = countOf(agents),
	) =>
		mounted.current && runningCount > 0
			? {
					id: RESTART_OFFER_TOAST_ID,
					duration: RESTART_OFFER_MS,
					action: {
						label: t({
							message: plural(runningCount, {
								one: "Restart # running agent",
								other: "Restart # running agents",
							}),
						}),
						onClick: () => ask(agents, runningCount),
					},
				}
			: {};

	return {
		countOf,
		ask,
		offer,
		dialog: (
			<RestartAgentsDialog
				count={asked?.count ?? null}
				onCancel={() => setAsked(null)}
				onConfirm={() => {
					if (asked) restart(asked.agents);
					setAsked(null);
				}}
			/>
		),
	};
}

export type OfferRestart = ReturnType<typeof useRestartRunningAgents>["offer"];
