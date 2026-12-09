import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { mintUserJwt } from "@superset/auth/server";
import { db } from "@superset/db/client";
import { members, users } from "@superset/db/schema";
import { eq } from "drizzle-orm";
import type { McpContext } from "./auth";
import type { McpToolCallEmitter } from "./define-tool";
import { createMcpServer } from "./server";

export interface InMemoryClientOptions {
	userId: string;
	organizationId: string;
	clientLabel: string;
	relayUrl: string;
	realtimeUrl: string;
	onToolCall?: McpToolCallEmitter;
}

/** The person can't act in the organization: no such person, or not a member of it. */
export class McpOwnerError extends Error {}

/**
 * The context a server-side caller acts with: one person in one of their
 * organizations, with a short-lived token for host calls.
 */
export async function mcpContextForUser({
	userId,
	organizationId,
	clientLabel,
	relayUrl,
	realtimeUrl,
}: Omit<InMemoryClientOptions, "onToolCall">): Promise<McpContext> {
	const [user] = await db
		.select({ email: users.email })
		.from(users)
		.where(eq(users.id, userId))
		.limit(1);
	if (!user) {
		throw new McpOwnerError(`User ${userId} not found`);
	}
	const memberships = await db
		.select({ organizationId: members.organizationId })
		.from(members)
		.where(eq(members.userId, userId));
	const organizationIds = [
		...new Set(memberships.map((m) => m.organizationId)),
	];
	if (!organizationIds.includes(organizationId)) {
		throw new McpOwnerError(
			`User ${userId} is not a member of organization ${organizationId}`,
		);
	}

	// Same scoping as resolveMcpContext: the relay trusts this claim, so the
	// host-call token must carry only the org this client is bound to.
	const bearerToken = await mintUserJwt({
		userId,
		organizationIds: [organizationId],
		ttlSeconds: 300,
	});

	return {
		userId,
		email: user.email,
		organizationId,
		organizationIds,
		source: "api-key",
		clientLabel,
		requestId: crypto.randomUUID(),
		bearerToken,
		relayUrl,
		realtimeUrl,
	};
}

/**
 * Build an in-memory MCP client/server pair for server-side agent integrations
 * (the Slack agent, the automations dispatcher, etc.). Auth context is wired
 * directly through the SDK's documented `authInfo` option on each request —
 * no transport monkey-patching.
 *
 * Callers MUST await the returned `cleanup()` to free the in-memory transport.
 * Use it inside a `try/finally` or with `await using` if your runtime supports it.
 */
export async function createInMemoryMcpClient({
	onToolCall,
	...caller
}: InMemoryClientOptions): Promise<{
	client: Client;
	cleanup: () => Promise<void>;
}> {
	const mcpContext = await mcpContextForUser(caller);

	const server = createMcpServer({ onToolCall });
	const [serverTransport, clientTransport] =
		InMemoryTransport.createLinkedPair();

	const originalSend = clientTransport.send.bind(clientTransport);
	clientTransport.send = (message, options) =>
		originalSend(message, {
			...options,
			authInfo: {
				token: "internal",
				clientId: "mcp-internal",
				scopes: ["mcp:full"],
				extra: { mcpContext },
			},
		});

	await server.connect(serverTransport);

	const client = new Client({
		name: "superset-internal",
		version: "1.0.0",
	});
	await client.connect(clientTransport);

	return {
		client,
		cleanup: async () => {
			await client.close();
			await server.close();
		},
	};
}
