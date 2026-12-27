import { PERIODS_INPUT } from "@superset/ui/cloud-usage-page/utils/cloudUsageQueries";
import { cloudTrpc } from "renderer/lib/cloud-trpc";

/** The usage pages' own period read is FORBIDDEN with the flag off; Billing's `limit: 1` read is not gated. */
export function useCloudUsageEnabled(): boolean {
	const { isSuccess, error } = cloudTrpc.cloud.periods.list.useQuery(
		PERIODS_INPUT,
		{ staleTime: 5 * 60_000, refetchOnWindowFocus: false },
	);
	return isSuccess || (error !== null && error.data?.code !== "FORBIDDEN");
}
