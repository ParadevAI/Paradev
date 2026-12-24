import { errorMessage } from "@superset/i18n/errors";
import type { LeaderboardPeriod } from "@superset/trpc/leaderboard-periods";
import { toast } from "@superset/ui/sonner";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { apiTrpcClient } from "renderer/lib/api-trpc-client";
import { launchBackfillDays, publishUsage } from "renderer/lib/leaderboard";
import {
	joinLeaderboard,
	leaveLeaderboard,
} from "renderer/routes/_authenticated/components/LeaderboardAutoPublish/hooks/useLeaderboardAutoPublish/autoPublishState";
import { useLocalHostService } from "renderer/routes/_authenticated/providers/LocalHostServiceProvider";

const MEMBERSHIP_KEY = ["leaderboard", "me"] as const;

export function useLeaderboardOptIn(period: LeaderboardPeriod = "all") {
	const { activeHostUrl, machineId } = useLocalHostService();
	const queryClient = useQueryClient();

	const membership = useQuery({
		queryKey: [...MEMBERSHIP_KEY, period] as const,
		queryFn: () => apiTrpcClient.leaderboard.me.query({ period }),
		staleTime: 60_000,
		retry: false,
	});

	// Every period variant of the membership query goes stale together, so
	// joining from one surface updates the rank shown on another.
	const refetchMembership = useCallback(
		() => queryClient.invalidateQueries({ queryKey: MEMBERSHIP_KEY }),
		[queryClient],
	);

	const [joining, setJoining] = useState(false);
	const [leaving, setLeaving] = useState(false);

	const join = useCallback(
		async (handle: string) => {
			setJoining(true);
			try {
				const { signal, published } = await joinLeaderboard(
					handle,
					(session) =>
						apiTrpcClient.leaderboard.join.mutate(
							{
								handle,
								visibility: "public",
							},
							{ signal: session, context: { skipBatch: true } },
						),
					activeHostUrl && machineId
						? async (signal, membership) =>
								(
									await publishUsage(
										activeHostUrl,
										machineId,
										launchBackfillDays(),
										signal,
										membership,
									)
								).days
						: undefined,
				);

				await refetchMembership();
				if (signal.aborted) return false;

				if (published === null) {
					toast.success(`Joined as ${handle}`);
					toast.error("Couldn't publish your usage yet. It'll retry shortly");
				} else {
					toast.success(
						published > 0
							? `Joined as ${handle}. Published ${published} ${published === 1 ? "day" : "days"}`
							: `Joined as ${handle}`,
					);
				}
				return true;
			} catch (error) {
				if (error instanceof DOMException && error.name === "AbortError")
					return false;
				toast.error(errorMessage(error, "Couldn't join"));
				return false;
			} finally {
				setJoining(false);
			}
		},
		[activeHostUrl, machineId, refetchMembership],
	);

	const leave = useCallback(async () => {
		setLeaving(true);
		try {
			await leaveLeaderboard((session) =>
				apiTrpcClient.leaderboard.leave.mutate(undefined, {
					signal: session,
					context: { skipBatch: true },
				}),
			);
			await refetchMembership();
			toast.success("Left the leaderboard and deleted your published usage");
			return true;
		} catch (error) {
			if (error instanceof DOMException && error.name === "AbortError")
				return false;
			toast.error(errorMessage(error, "Couldn't leave"));
			return false;
		} finally {
			setLeaving(false);
		}
	}, [refetchMembership]);

	return {
		membership: membership.data ?? null,
		handle: membership.data?.handle ?? null,
		optedIn: Boolean(membership.data),
		isLoading: membership.isLoading,
		join,
		leave,
		joining,
		leaving,
	};
}
