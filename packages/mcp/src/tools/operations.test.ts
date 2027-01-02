import { afterAll, beforeAll, expect, test } from "bun:test";
import type { McpToolContext } from "../tool-context";
import { MAX_RESULT_BYTES, resultBytes } from "../tool-result";
import { MCP_OPERATIONS } from "./operations";

const ROW_COUNT = 1000;
const SINGLE_RESULTS = new Set([
	"agents_explain",
	"agents_wait",
	"automations_get",
	"automations_get_prompt",
	"environments_config_get",
	"pages_get",
	"pages_pull",
	"plugins_request_connection",
	"tasks_get",
	"terminals_wait",
	"workspaces_get",
	"workspaces_move_status",
	"workspaces_open",
]);
const LIST_TOOLS = MCP_OPERATIONS.filter(
	(operation) =>
		operation.annotations.readOnlyHint && !SINGLE_RESULTS.has(operation.name),
);

const idOf = (index: number) =>
	`00000000-0000-4000-8000-${String(index).padStart(12, "0")}`;

const rows = Array.from({ length: ROW_COUNT }, (_, index) => ({
	id: idOf(index),
	key: `VARIABLE_${index}`,
	name: `Row ${index}`,
	displayName: `Row ${index}`,
	fullName: `acme/repository-${String(index).padStart(4, "0")}`,
	branch: `branch-${index}`,
	status: "asleep",
	connections: [],
	skills: [],
	snippet: "Row",
	createdByUserId: "user",
	createdAt: new Date(0),
	updatedAt: new Date(0),
	lastActiveAt: new Date(0),
	description: "d".repeat(500),
}));
const text = rows.map((row) => `${row.name} ${row.description}`).join("\n");

interface Query {
	limit?: number;
	offset?: number;
	cursor?: string;
	before?: { seq: number };
}

const page = ({ limit = ROW_COUNT, offset = 0 }: Query = {}) =>
	rows.slice(offset, offset + limit);

const RESPONSES: Record<string, (input?: Query) => unknown> = {
	"cloudWorkspace.available": () => ({ available: true }),
	"cloudWorkspace.sharing.get": () => ({ visibility: "org", grantees: rows }),
	"environment.builds": (input) => ({ builds: page(input) }),
	"integration.triggerOptions": () => ({ channels: rows, people: rows }),
	"page.listPaginated": ({ limit = 50, cursor = "0" } = {}) => {
		const end = Number(cursor) + limit;
		return {
			items: rows.slice(Number(cursor), end),
			nextCursor: end < ROW_COUNT ? String(end) : null,
		};
	},
	"sessions.read": ({ limit = 200, before = { seq: ROW_COUNT } } = {}) => {
		const start = Math.max(0, before.seq - limit);
		return {
			ok: true,
			envelopes: rows.slice(start, before.seq).map((event, index) => ({
				event,
				cursor: { epoch: "1", seq: start + index },
			})),
			nextBefore: start > 0 ? { epoch: "1", seq: start } : null,
		};
	},
	"terminal.list": () => ({ sessions: rows }),
	"terminal.snapshot": () => ({ text }),
	"terminalAgents.transcript": () => ({ text }),
};

const stubClient = (path: string[] = []): unknown =>
	new Proxy(
		{},
		{
			get: (_target, key) =>
				key === "query"
					? async (input?: Query) => (RESPONSES[path.join(".")] ?? page)(input)
					: stubClient([...path, String(key)]),
		},
	);

let storageServer: ReturnType<typeof Bun.serve>;
beforeAll(() => {
	storageServer = Bun.serve({
		port: 0,
		fetch: () => Response.json({ pageId: idOf(0), keys: rows }),
	});
});
afterAll(() => storageServer.stop(true));

const context = {
	userId: "user",
	organizationId: "org",
	api: stubClient(),
	host: async () => stubClient(),
	workspaceHost: async () => stubClient(),
	realtime: async () => ({ url: storageServer.url.origin, jwt: "" }),
} as unknown as McpToolContext;

const ANY_TOOL_INPUT = {
	automationId: idOf(0),
	environmentId: idOf(0),
	group: "slack",
	hostId: "host",
	id: idOf(0),
	query: "row",
	sessionId: "session",
	terminalId: "terminal",
	workspaceId: idOf(0),
};
const WITHOUT_FILTERS = [
	"automations_list",
	"workspaces_list",
	"workspaces_pull_requests",
];

function call(name: string, input: Record<string, unknown> = {}) {
	const operation = LIST_TOOLS.find((tool) => tool.name === name);
	if (!operation) throw new Error(`${name} is not a list tool`);
	return operation.run(
		operation.input.parse({
			...(WITHOUT_FILTERS.includes(name) ? {} : ANY_TOOL_INPUT),
			...input,
		}),
		context,
	) as Promise<unknown>;
}

test.each(
	LIST_TOOLS.map((operation) => operation.name),
)("%s stays inside the size budget with 1,000 rows", async (name) => {
	const output = await call(name);
	expect(resultBytes(output)).toBeGreaterThan(MAX_RESULT_BYTES / 50);
	expect(resultBytes(output)).toBeLessThanOrEqual(MAX_RESULT_BYTES);
});
