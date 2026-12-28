import { verifyOAuthQueryParams } from "@better-auth/oauth-provider";
import { CLI_OAUTH_CLIENT_IDS } from "@superset/shared/constants";
import { oauthResource } from "@superset/shared/oauth-resource";
import { acceptedAudiences } from "@superset/shared/verify-jwt";

export function oauthClientOptions(apiUrl: string, adminMcpUrl?: string) {
	return {
		allowDynamicClientRegistration: true,
		allowUnauthenticatedClientRegistration: true,
		clientRegistrationDefaultApplicationType: "infer" as const,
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

export async function consentResources(
	params: Record<string, string | string[] | undefined>,
	secret: string,
) {
	if (!params.resource) return [];
	const signedNames = new Set([params.ba_param ?? []].flat());
	const query = new URLSearchParams();
	for (const [name, value] of Object.entries(params)) {
		if (name !== "sig" && name !== "ba_param" && !signedNames.has(name))
			continue;
		for (const item of [value ?? []].flat()) query.append(name, item);
	}
	if (query.get("paradev_resource_binding") !== "1") return [];
	if (!(await verifyOAuthQueryParams(query.toString(), secret))) return [];
	return [...new Set(query.getAll("resource"))];
}
