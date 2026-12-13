import { COMPANY } from "@superset/shared/constants";
import {
	MCP_AUTH_URL,
	MCP_RESOURCE_METADATA_URL,
	MCP_SERVER_URL,
} from "@/lib/llms";

const FALLBACK_CARD = {
	name: "superset",
	title: "Paradev",
	icon: `${COMPANY.MARKETING_URL}/apple-touch-icon.png`,
	description:
		"Paradev MCP server: create Git-worktree workspaces, launch coding-agent sessions, set up automations, open terminals, and manage tasks on behalf of a Paradev user.",
	version: "0.1.0",
	serverUrl: MCP_SERVER_URL,
	transport: "streamable-http",
	documentationUrl: `${COMPANY.DOCS_URL}/mcp-server`,
	authentication: {
		type: "oauth2",
		resourceMetadataUrl: MCP_RESOURCE_METADATA_URL,
	},
	tools: [] as unknown[],
};

export async function GET() {
	let card: unknown = FALLBACK_CARD;
	try {
		const response = await fetch(
			`${MCP_AUTH_URL}/.well-known/mcp/server-card.json`,
			{ next: { revalidate: 3600 } },
		);
		if (response.ok) {
			card = await response.json();
		}
	} catch {
		// api unreachable; serve the static fallback
	}

	return Response.json(card, {
		headers: {
			"Access-Control-Allow-Origin": "*",
			"Cache-Control": "public, max-age=3600, s-maxage=3600",
		},
	});
}
