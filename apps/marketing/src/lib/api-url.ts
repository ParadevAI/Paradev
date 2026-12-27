import { CANONICAL_URLS } from "@superset/shared/constants";

export const API_URL = CANONICAL_URLS.API;
export const MCP_SERVER_URL = CANONICAL_URLS.MCP;

const mcpServerUrl = new URL(MCP_SERVER_URL);
export const MCP_AUTH_URL = mcpServerUrl.origin;
export const MCP_RESOURCE_METADATA_URL = `${MCP_AUTH_URL}/.well-known/oauth-protected-resource${mcpServerUrl.pathname}`;
