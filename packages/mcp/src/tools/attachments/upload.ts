import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { MAX_INLINE_ATTACHMENT_BYTES } from "@superset/shared/attachment-limits";
import { z } from "zod";
import { defineTool } from "../../define-tool";
import { hostServiceCall } from "../../host-service-client";

interface AttachmentUploadResult {
	attachmentId: string;
	originalFilename?: string;
	mediaType: string;
	sizeBytes: number;
}

const MAX_INLINE_ATTACHMENT_MIB = MAX_INLINE_ATTACHMENT_BYTES / 1024 / 1024;

export function register(server: McpServer): void {
	defineTool(server, {
		name: "attachments_upload",
		title: "Upload attachment",
		annotations: {
			readOnlyHint: false,
			destructiveHint: false,
			openWorldHint: true,
		},
		description: `Upload base64-encoded bytes to a host and return an attachmentId for agents_create or workspaces_create. Attachments are host-scoped and persist until attachments_delete removes them. Decoded bytes may be at most ${MAX_INLINE_ATTACHMENT_MIB} MiB; the host normalizes unsupported media types.`,
		inputSchema: {
			hostId: z
				.string()
				.min(1)
				.describe(
					"Host machineId that will store and later resolve the attachment. See hosts_list to enumerate accessible hosts.",
				),
			data: z
				.string()
				.min(1)
				.describe("Attachment bytes encoded as a base64 string."),
			mediaType: z
				.string()
				.min(1)
				.describe("Declared media type, for example image/png."),
			originalFilename: z
				.string()
				.min(1)
				.optional()
				.describe("Original filename including its extension, when known."),
		},
		handler: async (input, ctx) => {
			return hostServiceCall<AttachmentUploadResult>(
				{
					relayUrl: ctx.relayUrl,
					organizationId: ctx.organizationId,
					hostId: input.hostId,
					jwt: ctx.bearerToken,
				},
				"attachments.upload",
				"mutation",
				{
					data: { kind: "base64", data: input.data },
					mediaType: input.mediaType,
					originalFilename: input.originalFilename,
				},
			);
		},
	});
}
