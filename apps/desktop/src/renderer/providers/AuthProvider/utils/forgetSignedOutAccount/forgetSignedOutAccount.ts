import type { QueryClient } from "@tanstack/react-query";
import { forgetJwt, setAuthToken } from "renderer/lib/auth-client";
import { setCloudOrganizationId } from "renderer/lib/cloudRequestContext";
import { dropCloudQueries } from "renderer/lib/dropCloudQueries";

export function forgetSignedOutAccount(queryClient: QueryClient): void {
	setAuthToken(null);
	forgetJwt();
	setCloudOrganizationId(null);
	dropCloudQueries(queryClient);
}
