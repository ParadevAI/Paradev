import { expect, test } from "bun:test";
import type { ToolContext } from "@superset/tools";
import { MAX_RESULT_BYTES, resultBytes } from "../../tool-result";
import { mcpPagesList } from "./list";

const LONGEST_CURSOR = "c".repeat(256);

async function listedBytes(descriptionLength: number) {
	const pages = Array.from({ length: 200 }, (_, index) => ({
		id: index,
		description: "d".repeat(descriptionLength),
	}));
	const query = async ({ limit = 50 }) => ({
		items: pages.slice(0, limit),
		nextCursor: limit < pages.length ? LONGEST_CURSOR : null,
	});
	const output = await mcpPagesList.run(
		mcpPagesList.input.parse({ limit: 200 }),
		{ api: { page: { listPaginated: { query } } } } as unknown as ToolContext,
	);
	return resultBytes(output);
}

test("leaves room for the cursor that a shortened batch gets", async () => {
	const sizes = [300, 320, 340, 360, 380, 400].map(listedBytes);
	expect(Math.max(...(await Promise.all(sizes)))).toBeLessThanOrEqual(
		MAX_RESULT_BYTES,
	);
});
