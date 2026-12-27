"use client";

import {
	CloudWorkspacePage,
	cloudUsageQueries,
	workspacesFilters,
} from "@superset/ui/cloud-usage-page";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import { useTRPC } from "@/trpc/react";
import { CloudUsageLink } from "../../../../components/CloudUsageLink";
import { useCloudUsagePeriod } from "../../../../hooks/useCloudUsagePeriod";
import { cloudUsageHref } from "../../../../utils/cloudUsageHref";

export function CloudWorkspaceSettings({
	workspaceId,
}: {
	workspaceId: string;
}) {
	const trpc = useTRPC();
	const router = useRouter();
	const searchParams = useSearchParams();
	const { rows, page } = workspacesFilters((key) => searchParams.get(key));
	const { periods, period, range } = useCloudUsagePeriod();
	const queries = cloudUsageQueries({
		range,
		periodsLoaded: periods.isSuccess,
		isAdmin: false,
		workspaceId,
		filters: { rows },
	});
	const workspace = useQuery({
		...trpc.cloud.usage.query.queryOptions(queries.workspace.input),
		enabled: queries.workspace.enabled,
	});
	const allTime = useQuery({
		...trpc.cloud.usage.query.queryOptions(queries.workspaceAllTime.input),
		enabled: queries.workspaceAllTime.enabled,
	});
	const boots = useInfiniteQuery({
		...trpc.cloud.boots.list.infiniteQueryOptions(queries.boots.input, {
			getNextPageParam: (page) => page.nextCursor,
		}),
		enabled: queries.boots.enabled,
	});

	return (
		<div className="mx-auto max-w-5xl">
			<CloudWorkspacePage
				Link={CloudUsageLink}
				periods={periods}
				period={period}
				workspaceId={workspaceId}
				navigate={(to) => router.replace(cloudUsageHref(to), { scroll: false })}
				workspace={workspace}
				allTime={allTime}
				boots={boots}
				paging={{ rows, page }}
			/>
		</div>
	);
}
