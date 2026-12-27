import { CLI_OAUTH_CLIENT_IDS } from "@superset/shared/constants";
import { oauthResource } from "@superset/shared/oauth-resource";
import { acceptedAudiences } from "@superset/shared/verify-jwt";

export function oauthResources(apiUrl: string, adminMcpUrl?: string) {
	return {
		resources: [
			...acceptedAudiences(apiUrl),
			...(adminMcpUrl ? [adminMcpUrl] : []),
		],
		// Existing clients have no resource links. Consent binds each grant instead.
		enforcePerClientResources: false,
		legacyRefreshResources: (clientId: string) =>
			CLI_OAUTH_CLIENT_IDS.includes(clientId)
				? [oauthResource(apiUrl)]
				: undefined,
	};
}
