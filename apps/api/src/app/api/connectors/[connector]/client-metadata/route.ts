import { getConnector } from "@superset/shared/connectors";
import { CANONICAL_URLS } from "@superset/shared/constants";
import { clientMetadataUrl, redirectUriFor } from "@superset/trpc/connectors";

export async function GET(
	_request: Request,
	{ params }: { params: Promise<{ connector: string }> },
) {
	const { connector: slug } = await params;
	const connector = getConnector(slug);
	if (!connector) {
		return Response.json({ error: "Unknown connector" }, { status: 404 });
	}

	const dynamicMethod = connector.methods.find(
		(method) => method.type === "oauth2" && method.client === "dynamic",
	);
	const vendorMetadata =
		dynamicMethod?.type === "oauth2" ? dynamicMethod.client_metadata : {};

	return Response.json(
		{
			...vendorMetadata,
			client_id: clientMetadataUrl(slug),
			client_name: "Paradev",
			client_uri: CANONICAL_URLS.MARKETING,
			redirect_uris: [redirectUriFor(slug)],
			grant_types: ["authorization_code", "refresh_token"],
			response_types: ["code"],
			token_endpoint_auth_method: "none",
			application_type: "web",
		},
		{
			headers: {
				"cache-control": "public, max-age=3600",
				"content-type": "application/json",
			},
		},
	);
}
