"use client";

import { Trans } from "@lingui/react/macro";
import { Skeleton } from "@superset/ui/skeleton";

export function PlansSkeleton() {
	return (
		<div className="min-h-[520px] space-y-4 @min-[820px]:min-h-[1360px]">
			<Skeleton className="h-4 w-24" />
			<Skeleton className="h-5 w-32" />
			<Skeleton className="h-40 w-full" />
			<Skeleton className="h-24 w-full" />
			<output className="sr-only">
				<Trans>Loading plans</Trans>
			</output>
		</div>
	);
}
