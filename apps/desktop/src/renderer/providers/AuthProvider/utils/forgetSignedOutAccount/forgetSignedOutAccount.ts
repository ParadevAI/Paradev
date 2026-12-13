import type { QueryClient } from "@tanstack/react-query";
import { setAuthToken, setJwt } from "renderer/lib/auth-client";
import { setCloudOrganizationId } from "renderer/lib/cloudRequestContext";
import { dropCloudQueries } from "renderer/lib/dropCloudQueries";

export function forgetSignedOutAccount(queryClient: QueryClient): void {
	setAuthToken(null);
	setJwt(null);
	setCloudOrganizationId(null);
	dropCloudQueries(queryClient);
}
