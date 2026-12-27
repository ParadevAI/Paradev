"use client";

import { Trans, useLingui } from "@lingui/react/macro";
import { Tooltip, TooltipContent, TooltipTrigger } from "@superset/ui/tooltip";
import { useQuery } from "@tanstack/react-query";
import { useTRPC } from "@/trpc/react";

const WATCHING_REFRESH_MS = 30_000;
const IDLE_REFRESH_MS = 5 * 60_000;

interface PageWatchBadgeProps {
	slug: string;
	initialWatching: boolean;
	initialAgentId: string | null;
}

export function PageWatchBadge({
	slug,
	initialWatching,
	initialAgentId,
}: PageWatchBadgeProps) {
	const { t } = useLingui();
	const trpc = useTRPC();
	const { data } = useQuery({
		...trpc.page.get.queryOptions({ slug }),
		refetchInterval: (query) =>
			(query.state.data?.watch.watching ?? initialWatching)
				? WATCHING_REFRESH_MS
				: IDLE_REFRESH_MS,
		refetchIntervalInBackground: false,
	});

	const watch = data?.watch ?? {
		watching: initialWatching,
		agentId: initialAgentId,
	};

	if (!watch.watching) return null;
	const agentId = watch.agentId;

	return (
		<Tooltip>
			<TooltipTrigger asChild>
				<span className="flex items-center gap-1.5 text-muted-foreground text-xs">
					<span className="relative flex size-1.5">
						<span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-500 opacity-60 motion-reduce:hidden" />
						<span className="relative inline-flex size-1.5 rounded-full bg-emerald-500" />
					</span>
					<span className="hidden sm:inline">
						{agentId ? t`${agentId} is watching` : t`An agent is watching`}
					</span>
				</span>
			</TooltipTrigger>
			<TooltipContent side="bottom">
				<Trans>
					New comments on this page are sent to the agent as you leave them.
				</Trans>
			</TooltipContent>
		</Tooltip>
	);
}
