import { auth } from "@superset/auth/server";
import { CANONICAL_URLS } from "@superset/shared/constants";
import { env } from "@/env";
import {
	buildProtectedResourceMetadata,
	MCP_RESOURCE_PATH,
	mcpResourceOrigin,
} from "@/lib/oauth-metadata";

interface RouteContext {
	params: Promise<{
		path: string[];
	}>;
}

export async function GET(
	request: Request,
	{ params }: RouteContext,
): Promise<Response> {
	const { path } = await params;
	const authServerMetadata = await auth.api.getOAuthServerConfig({
		headers: request.headers,
	});
	const resourcePath = `/${path.join("/")}`;

	return Response.json(
		buildProtectedResourceMetadata(request, resourcePath, {
			resourceUrl: `${mcpResourceOrigin(request, env.NEXT_PUBLIC_API_URL)}${MCP_RESOURCE_PATH}`,
			authorizationServerUrl:
				typeof authServerMetadata.issuer === "string"
					? authServerMetadata.issuer
					: undefined,
			resourceName: "Paradev MCP Server",
			resourceDocumentation: `${CANONICAL_URLS.MARKETING}/auth.md`,
			scopesSupported: Array.isArray(authServerMetadata.scopes_supported)
				? authServerMetadata.scopes_supported
				: undefined,
		}),
		{
			headers: {
				"Access-Control-Allow-Origin": "*",
				"Cache-Control": "max-age=3600",
			},
		},
	);
}
