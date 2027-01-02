import { afterAll, beforeAll, expect, test } from "bun:test";
import type { McpToolContext } from "../tool-context";
import { MAX_RESULT_BYTES, resultBytes } from "../tool-result";
import { MCP_OPERATIONS, SINGLE_RESULT_TOOLS } from "./operations";

const ROW_COUNT = 1000;
const LIST_TOOLS = MCP_OPERATIONS.filter(
	(operation) =>
		operation.annotations.readOnlyHint &&
		!SINGLE_RESULT_TOOLS.has(operation.name),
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
	checks: [],
	config: "",
	thumbnailStorageKey: "",
	thumbnailUrl: "",
	viewUrl: "",
}));
const lines = rows.map((row) => `${row.name} ${row.description}`);

interface Query {
	maxLines?: number;
	limit?: number;
	offset?: number;
	cursor?: string;
	before?: { seq: number };
}

const page = ({ limit = ROW_COUNT, offset = 0 }: Query = {}) =>
	rows.slice(offset, offset + limit);
const orderedByLimit = (input?: Query) => page(input).reverse();
const filteredAfterLimit = (input?: Query) =>
	page(input).filter((_, index) => index % 10 > 0);

const RESPONSES: Record<string, (input?: Query) => unknown> = {
	"cloudWorkspace.available": () => ({ available: true }),
	"cloudWorkspace.sharing.get": () => ({ visibility: "org", grantees: rows }),
	"environment.builds": (input) => ({ builds: page(input) }),
	"integration.triggerOptions": () => ({
		channels: rows,
		people: rows.slice(0, 30),
		teams: [],
	}),
	"organization.members.list": orderedByLimit,
	"page.listPaginated": ({ limit = 50, cursor = "0" } = {}) => {
		const end = Number(cursor) + limit;
		return {
			items: rows.slice(Number(cursor), end),
			nextCursor: end < ROW_COUNT ? String(end) : null,
		};
	},
	"sessions.list": filteredAfterLimit,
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
	"terminal.snapshot": ({ maxLines = ROW_COUNT } = {}) => ({
		text: lines.slice(-maxLines).join("\n"),
	}),
	"terminalAgents.transcript": () => ({ text: lines.join("\n") }),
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

interface Page {
	note?: string;
	nextCursor?: string | null;
	nextBefore?: unknown;
}

function nextPage({ note, nextCursor, nextBefore }: Page) {
	const offset = note?.match(/Pass offset (\d+)/)?.[1];
	if (offset) return { offset: Number(offset) };
	if (nextCursor) return { cursor: nextCursor };
	return nextBefore ? { before: nextBefore } : undefined;
}

test.each([
	["environments_repos", {}, ROW_COUNT],
	["automations_trigger_options", {}, ROW_COUNT + 30],
	["tasks_list", { limit: 20 }, ROW_COUNT],
	["tasks_list", { limit: 500 }, ROW_COUNT],
	["automations_logs", {}, 100],
	["environments_builds", {}, 100],
	["organization_members_list", { limit: 20 }, 100],
	["sessions_list", {}, 180],
	["pages_list", { limit: 200 }, ROW_COUNT],
	["sessions_read", {}, ROW_COUNT],
	["agents_read", {}, ROW_COUNT],
	["terminals_read", { maxLines: 20 }, ROW_COUNT],
])("%s %j reaches %i rows, each of them once", async (name, input, reached) => {
	const seen: string[] = [];
	for (let next: object | undefined = input; next; ) {
		const output = (await call(name, { ...input, ...next })) as Page;
		expect(resultBytes(output)).toBeLessThanOrEqual(MAX_RESULT_BYTES);
		const lists = Object.values(output).filter(Array.isArray);
		const text = "text" in output ? String(output.text).split("\n") : [];
		seen.push(
			...(Array.isArray(output) ? output : [...lists.flat(), ...text]).map(
				(row) => JSON.stringify(row),
			),
		);
		next = nextPage(output);
	}
	expect(seen).toHaveLength(reached);
	expect(new Set(seen).size).toBe(Math.min(reached, ROW_COUNT));
});

test("returns 500 rows by default when the tool has no page size of its own", async () => {
	expect(await call("environments_repos")).toMatchObject({
		total: ROW_COUNT,
		note: "500 of 1000 rows. Pass offset 500 for the next ones.",
		result: { length: 500 },
	});
});

test("names the most rows that a tool can list instead of an offset past them", async () => {
	expect(
		await call("organization_members_list", { limit: 20, offset: 80 }),
	).toMatchObject({
		note: "20 rows. This tool can list only the first 100.",
	});
	expect(
		await call("organization_members_list", { offset: 100 }),
	).toMatchObject({
		note: "0 rows. This tool can list only the first 100.",
		members: [],
	});
});

test("claims no total for a list that the host may have cut", async () => {
	const page = await call("sessions_list", { limit: 20 });
	expect(page).toMatchObject({
		note: "20 rows. Pass offset 20 for the next ones.",
	});
	expect(page).not.toHaveProperty("total");
});

test("returns no lines, and no older ones, when the offset is past the text", async () => {
	expect(await call("terminals_read", { offset: ROW_COUNT })).toEqual({
		note: "0 lines.",
		text: "",
	});
});

test("leaves out a list that an earlier page completed, but not one that is empty", async () => {
	const page = await call("automations_trigger_options", { offset: 30 });
	expect(page).toMatchObject({ channels: expect.anything(), teams: [] });
	expect(page).not.toHaveProperty("people");
});

test.each([
	["environments_list", "config"],
	["pages_list", "thumbnailUrl"],
	["pages_list", "thumbnailStorageKey"],
	["pages_list", "viewUrl"],
	["workspaces_pull_requests", "checks"],
])("%s leaves %s out of its rows", async (name, field) => {
	const output = (await call(name)) as Record<string, unknown>;
	const [row] = Object.values(output).filter(Array.isArray).flat();
	expect(row).toHaveProperty("id");
	expect(row).not.toHaveProperty(field);
});

test("starts with the newest comment threads, except on one page", async () => {
	expect(await call("pages_comments_list")).toMatchObject({
		result: { 0: { id: idOf(ROW_COUNT - 1) } },
	});
	expect(await call("pages_comments_list", { pageId: idOf(0) })).toMatchObject({
		result: { 0: { id: idOf(0) } },
	});
});
