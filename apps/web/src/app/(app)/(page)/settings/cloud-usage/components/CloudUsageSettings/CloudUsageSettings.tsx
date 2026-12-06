"use client";

import {
	CloudUsagePage,
	cloudUsageQueries,
} from "@superset/ui/cloud-usage-page";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useTRPC } from "@/trpc/react";
import { useCloudUsagePeriod } from "../../hooks/useCloudUsagePeriod";
import { cloudUsageHref } from "../../utils/cloudUsageHref";
import { CloudUsageLink } from "../CloudUsageLink";

export function CloudUsageSettings({ isAdmin }: { isAdmin: boolean }) {
	const trpc = useTRPC();
	const router = useRouter();
	const { periods, period, range } = useCloudUsagePeriod();
	const queries = cloudUsageQueries({
		range,
		periodsLoaded: periods.isSuccess,
		isAdmin,
	});
	const byDay = useQuery({
		...trpc.cloud.usage.query.queryOptions(queries.byDay.input),
		enabled: queries.byDay.enabled,
	});
	const byPerson = useQuery({
		...trpc.cloud.usage.query.queryOptions(queries.byPerson.input),
		enabled: queries.byPerson.enabled,
	});
	const workspaces = useQuery({
		...trpc.cloud.usage.query.queryOptions(queries.topWorkspaces.input),
		enabled: queries.topWorkspaces.enabled,
	});

	return (
		<div className="mx-auto max-w-5xl">
			<CloudUsagePage
				Link={CloudUsageLink}
				isAdmin={isAdmin}
				periods={periods}
				period={period}
				onPeriodChange={(id) =>
					router.push(cloudUsageHref({ view: "overview", period: id }))
				}
				byDay={byDay}
				byPerson={byPerson}
				workspaces={workspaces}
			/>
		</div>
	);
}
