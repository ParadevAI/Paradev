import { expect, test } from "bun:test";
import type { McpToolContext } from "../../tool-context";
import { pagedList } from "../paged-list";
import { mcpTasksList } from "./list";

const LAST_PAGE_NOTE =
	"This tool can list only the first 500 Linear issues. Narrow the search to reach others.";

const issues = Array.from({ length: 600 }, (_, index) => ({
	identifier: `ENG-${index}`,
	title: "t".repeat(200),
}));

const context = {
	organizationId: "org",
	api: {
		organization: {
			getActive: { query: async () => ({ taskTracker: "linear" }) },
		},
		integration: {
			linear: {
				issues: { query: async () => ({ issues, nextCursor: null }) },
			},
		},
	},
} as unknown as McpToolContext;

const tasksList = pagedList(mcpTasksList);
const list = (input: Record<string, unknown>) =>
	tasksList.run(tasksList.input.parse(input), context) as Promise<unknown>;

test.each([
	[450, 50],
	[470, 30],
])("from offset %i, returns the last %i Linear issues it can list and says so", async (offset, count) => {
	expect(await list({ offset })).toEqual({
		note: LAST_PAGE_NOTE,
		result: issues.slice(offset, offset + count),
	});
});

test("names the next offset while there are more Linear issues it can list", async () => {
	expect(await list({ offset: 440 })).toMatchObject({
		note: "50 rows. Pass offset 490 for the next ones.",
	});
	expect(await list({ limit: 500 })).toMatchObject({
		note: expect.stringMatching(
			/^\d+ rows\. Pass offset \d+ for the next ones\. This tool can list only/,
		),
	});
});

test("refuses an offset past the last Linear issue it can list", async () => {
	await expect(list({ offset: 500 })).rejects.toThrow("at most 500 Linear");
});
