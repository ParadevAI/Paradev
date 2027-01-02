import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

/** Chat hosts cut or drop larger results, and a view then gets no data. */
export const MAX_RESULT_BYTES = 100_000;

export function toolResult(data: unknown): CallToolResult {
	return {
		structuredContent:
			data && typeof data === "object" && !Array.isArray(data)
				? (data as Record<string, unknown>)
				: { result: data },
		content: [
			{
				type: "text" as const,
				text: JSON.stringify(data, null, 2),
			},
		],
	};
}

export function resultBytes(data: unknown): number {
	return Buffer.byteLength(JSON.stringify(toolResult(data)));
}
