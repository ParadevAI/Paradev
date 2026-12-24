import { errorMessage } from "@superset/i18n/errors";
import type { LeaderboardPeriod } from "@superset/trpc/leaderboard-periods";
import { toast } from "@superset/ui/sonner";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { apiTrpcClient } from "renderer/lib/api-trpc-client";
import { launchBackfillDays, publishUsage } from "renderer/lib/leaderboard";
import {
	captureJoinScope,
	clearAutoPublishState,
	publishBackfill,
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
			const scope = captureJoinScope();
			setJoining(true);
			try {
				try {
					await apiTrpcClient.leaderboard.join.mutate({
						handle,
						visibility: "public",
					});
				} catch (error) {
					if (!scope.membership.aborted)
						toast.error(errorMessage(error, "Couldn't join"));
					return false;
				}

				const { signal, published } = await publishBackfill(
					handle,
					activeHostUrl && machineId
						? async (signal) =>
								(
									await publishUsage(
										activeHostUrl,
										machineId,
										launchBackfillDays(),
										signal,
									)
								).days
						: undefined,
					scope,
				);

				if (signal.aborted) return false;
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
			} finally {
				setJoining(false);
			}
		},
		[activeHostUrl, machineId, refetchMembership],
	);

	const leave = useCallback(async () => {
		setLeaving(true);
		try {
			await apiTrpcClient.leaderboard.leave.mutate();
			clearAutoPublishState();
			await refetchMembership();
			toast.success("Left the leaderboard and deleted your published usage");
			return true;
		} catch (error) {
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
