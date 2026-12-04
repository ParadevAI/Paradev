import { COMPANY } from "@superset/shared/constants";
import { MCP_RESOURCE_METADATA_URL, MCP_SERVER_URL } from "@/lib/llms";

export function GET() {
	return Response.json(
		{
			servers: [
				{
					name: "superset",
					description:
						"Paradev MCP server: orchestrate parallel coding agents, workspaces, automations, and tasks.",
					url: MCP_SERVER_URL,
					transport: "streamable-http",
					serverCard: `${COMPANY.MARKETING_URL}/.well-known/mcp/server-card.json`,
					authentication: {
						type: "oauth2",
						resourceMetadataUrl: MCP_RESOURCE_METADATA_URL,
					},
					documentation: `${COMPANY.DOCS_URL}/mcp-server`,
				},
				{
					name: "superset-docs",
					description:
						"Paradev documentation over MCP: search and read docs pages.",
					url: `${COMPANY.DOCS_URL}/mcp`,
					transport: "streamable-http",
					authentication: { type: "none" },
				},
			],
		},
		{
			headers: {
				"Access-Control-Allow-Origin": "*",
				"Cache-Control": "public, max-age=3600, s-maxage=3600",
			},
		},
	);
}
