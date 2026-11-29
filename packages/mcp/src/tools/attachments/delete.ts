import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { defineTool } from "../../define-tool";
import { hostServiceCall } from "../../host-service-client";

export function register(server: McpServer): void {
	defineTool(server, {
		name: "attachments_delete",
		title: "Delete attachment",
		annotations: {
			readOnlyHint: false,
			destructiveHint: true,
			openWorldHint: true,
		},
		description:
			"Delete a host-scoped attachment after it is no longer needed. The operation is idempotent and succeeds when the attachment is already absent; do not use it to confirm that an attachment existed.",
		inputSchema: {
			hostId: z
				.string()
				.min(1)
				.describe("Host machineId that stores the attachment."),
			attachmentId: z.string().uuid().describe("Attachment UUID to delete."),
		},
		handler: async (input, ctx) => {
			return hostServiceCall<{ success: true }>(
				{
					relayUrl: ctx.relayUrl,
					organizationId: ctx.organizationId,
					hostId: input.hostId,
					jwt: ctx.bearerToken,
				},
				"attachments.delete",
				"mutation",
				{ attachmentId: input.attachmentId },
			);
		},
	});
}
