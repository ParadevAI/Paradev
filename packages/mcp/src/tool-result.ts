import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";

/** Chat hosts cut or drop larger results, and a view then gets no data. */
export const MAX_RESULT_BYTES = 100_000;

export function toolResult(data: unknown): CallToolResult {
	return {
		structuredContent:
			data && typeof data === "object" && !Array.isArray(data)
				? (data as Record<string, unknown>)
				: { result: data },
		content: [{ type: "text" as const, text: JSON.stringify(data) }],
	};
}

export function resultBytes(data: unknown): number {
	return Buffer.byteLength(JSON.stringify(toolResult(data)));
}

/**
 * The largest count up to `wanted` whose result is inside the budget. One is
 * always returned, whatever its size, so that paging never stands still.
 */
export function mostThatFits(
	wanted: number,
	resultFor: (count: number) => unknown,
): number {
	const fitsBudget = (count: number) =>
		resultBytes(resultFor(count)) <= MAX_RESULT_BYTES;
	if (fitsBudget(wanted)) return wanted;
	let fits = 1;
	let tooMany = wanted;
	while (tooMany - fits > 1) {
		const middle = Math.floor((fits + tooMany) / 2);
		if (fitsBudget(middle)) fits = middle;
		else tooMany = middle;
	}
	return fits;
}
