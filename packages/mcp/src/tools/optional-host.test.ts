import { expect, test } from "bun:test";
import type { McpToolContext } from "../tool-context";
import { MCP_OPERATIONS } from "./operations";

const contextWith = (hosts: { id: string; name: string }[]) =>
	({
		organizationId: "org",
		api: { host: { list: { query: async () => hosts } } },
		host: async (hostId: string) => {
			const query = async () => [{ hostId, presetId: "claude" }];
			return {
				project: { list: { query } },
				pageWatch: { getAll: { query } },
				settings: { agentConfigs: { list: { query } } },
			};
		},
	}) as unknown as McpToolContext;

const laptop = { id: "laptop-id", name: "Laptop" };
const desktop = { id: "desktop-id", name: "Desktop" };

test.each([
	"projects_list",
	"agents_list",
	"pages_watch_list",
])("%s needs a hostId only when the user has several machines", async (name) => {
	const operation = MCP_OPERATIONS.find((tool) => tool.name === name);
	const list = async (hosts: (typeof laptop)[], hostId?: string) =>
		operation?.run(operation.input.parse({ hostId }), contextWith(hosts));

	expect(await list([])).toEqual({
		note: expect.stringContaining("no machine"),
		result: [],
	});
	expect(await list([laptop])).toMatchObject([{ hostId: laptop.id }]);
	expect(await list([laptop, desktop], desktop.id)).toMatchObject([
		{ hostId: desktop.id },
	]);
	expect(list([laptop, desktop])).rejects.toMatchObject({
		message: "The user has several machines",
		hint: "Pass hostId with one of: laptop-id (Laptop), desktop-id (Desktop)",
	});
});
