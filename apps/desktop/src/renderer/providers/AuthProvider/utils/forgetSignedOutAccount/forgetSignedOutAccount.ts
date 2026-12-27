import type { QueryClient } from "@tanstack/react-query";
import { HOST_ROUTER_ACCOUNTS_QUERY_KEY } from "renderer/hooks/host-service/useHostAgentRouter";
import { HOST_USAGE_QUOTA_QUERY_KEY } from "renderer/hooks/host-service/useHostUsageQuota";
import { forgetJwt, setAuthToken } from "renderer/lib/auth-client";
import { setCloudOrganizationId } from "renderer/lib/cloudRequestContext";
import { dropCloudQueries } from "renderer/lib/dropCloudQueries";

export function forgetSignedOutAccount(queryClient: QueryClient): void {
	setAuthToken(null);
	forgetJwt();
	setCloudOrganizationId(null);
	dropCloudQueries(queryClient);
	queryClient.removeQueries({ queryKey: HOST_ROUTER_ACCOUNTS_QUERY_KEY });
	queryClient.removeQueries({ queryKey: HOST_USAGE_QUOTA_QUERY_KEY });
}
