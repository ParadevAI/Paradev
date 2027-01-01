import {
	createApiClient,
	createHostClient,
	type ToolContext,
} from "@superset/tools";
import type { McpContext } from "./auth";
import { createMcpCaller } from "./caller";
import { hostServiceCall } from "./host-service-client";
import { workspaceServiceCall } from "./workspace-service-target";

type Procedure = (input: unknown) => Promise<unknown>;

export interface McpToolContext extends ToolContext {
	userId: string;
}

export function createToolContext(
	ctx: McpContext,
	signal?: AbortSignal,
): McpToolContext {
	return {
		userId: ctx.userId,
		organizationId: ctx.organizationId,
		signal,
		api: createApiClient(async (path, _type, input) => {
			const procedure = path
				.split(".")
				.reduce<unknown>(
					(node, key) => (node as Record<string, unknown>)[key],
					createMcpCaller(ctx),
				) as Procedure;
			return procedure(input);
		}),
		workspaceHost: async (workspaceId, hostId) =>
			createHostClient((path, type, input) =>
				workspaceServiceCall({ hostId, workspaceId }, ctx, path, type, input),
			),
		host: async (hostId) =>
			createHostClient((path, type, input) =>
				hostServiceCall(
					{
						relayUrl: ctx.relayUrl,
						organizationId: ctx.organizationId,
						hostId,
						jwt: ctx.bearerToken,
					},
					path,
					type,
					input,
				),
			),
		realtime: async () => ({ url: ctx.realtimeUrl, jwt: ctx.bearerToken }),
	};
}
