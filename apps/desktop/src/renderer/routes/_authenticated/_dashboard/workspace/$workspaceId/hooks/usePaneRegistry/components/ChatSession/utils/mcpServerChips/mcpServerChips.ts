import type { ComposerChip } from "@superset/chat-ui/PromptInput";
import type { McpServerEntry } from "@superset/shared/mcp-servers";
import { SUPERSET_API_URL } from "@superset/shared/plugins";

export const PLUGIN_PROXY_PREFIX = `${SUPERSET_API_URL}/mcp/plugins/`;

const TOKEN_PREFIX = "@mcp/";
const SEGMENT = "[\\w-]+(?:\\.[\\w-]+)*";
const TOKEN_PATTERN = new RegExp(
	`(^|[\\s([{])(${TOKEN_PREFIX}${SEGMENT}(?:/${SEGMENT})?)(?=$|[\\s)\\]}.!?;,:])`,
	"g",
);

type McpChipData = {
	elementKind: "other";
	mcpServer: string;
	url?: string;
};

function tokenSafe(value: string): string {
	return value.replace(/[^\w.-]+/g, "-").replace(/^\.+|\.+$/g, "") || "server";
}

export function mcpServerToken(
	server: Pick<McpServerEntry, "name" | "agent" | "scope">,
	servers: readonly Pick<McpServerEntry, "name" | "agent" | "scope">[],
): string {
	const name = tokenSafe(server.name);
	const namesakes = servers.filter(
		(other) => other.agent === server.agent && tokenSafe(other.name) === name,
	);
	return namesakes.length <= 1
		? `${TOKEN_PREFIX}${name}`
		: `${TOKEN_PREFIX}${server.scope}/${name}`;
}

export function mcpServerChip(
	{ name, url }: Pick<McpServerEntry, "name" | "url">,
	token: string,
	iconUrl?: string,
): ComposerChip {
	return {
		label: name,
		serialized: token,
		...(iconUrl ? { iconUrl } : {}),
		data: {
			elementKind: "other",
			mcpServer: name,
			...(url?.startsWith(PLUGIN_PROXY_PREFIX) ? { url } : {}),
		} satisfies McpChipData,
	};
}

function mcpServerOfChip(chip: ComposerChip): string | null {
	const server = (chip.data as Partial<McpChipData> | undefined)?.mcpServer;
	return typeof server === "string" ? server : null;
}

/**
 * The server a chip names, read from the catalog by its token: a chip
 * restored before the catalog loaded holds only a guess from the token.
 * A picked plugin server also holds its URL: another plugin can take the name.
 */
export function resolveMcpServerName(
	chip: ComposerChip,
	servers: readonly Pick<McpServerEntry, "name" | "agent" | "scope" | "url">[],
	agent: string | undefined,
): string | null {
	const fallback = mcpServerOfChip(chip);
	if (fallback === null) return null;
	const { url } = chip.data as Partial<McpChipData>;
	const ofAgent = servers.filter((candidate) => candidate.agent === agent);
	const named = ofAgent.find(
		(candidate) => mcpServerToken(candidate, servers) === chip.serialized,
	);
	if (url && named?.url !== url) {
		const moved = ofAgent.find((candidate) => candidate.url === url);
		if (moved || named) return moved?.name ?? null;
	}
	return named?.name ?? fallback;
}

interface McpTokenMatch {
	start: number;
	end: number;
	token: string;
	name: string;
}

export function findMcpServerTokens(text: string): McpTokenMatch[] {
	return [...text.matchAll(TOKEN_PATTERN)].map((match) => {
		const token = match[2] ?? "";
		const start = (match.index ?? 0) + (match[1]?.length ?? 0);
		return {
			start,
			end: start + token.length,
			token,
			name: token.slice(token.lastIndexOf("/") + 1),
		};
	});
}

export function mcpContextLine(serverNames: readonly string[]): string | null {
	const names = [...new Set(serverNames)];
	if (names.length === 0) return null;
	const list = names.map((name) => JSON.stringify(name)).join(", ");
	return `MCP context: Use the configured MCP server${names.length === 1 ? "" : "s"} ${list} when relevant to this request.`;
}
