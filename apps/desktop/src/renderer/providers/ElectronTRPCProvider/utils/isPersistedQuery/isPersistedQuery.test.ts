import { describe, expect, test } from "bun:test";
import { isPersistedQuery } from "./isPersistedQuery";

const DAY = 24 * 60 * 60 * 1000;
const persisted = (queryKey: readonly unknown[], meta?: object) =>
	isPersistedQuery({
		queryKey,
		meta: meta as Record<string, unknown> | undefined,
		dataUpdatedAt: 1_000_000,
		now: 1_000_000,
		maxAgeMs: DAY,
	});
const trpc = (path: string, input?: object) => [
	path.split("."),
	{ input, type: "query" },
];

describe("isPersistedQuery", () => {
	test("keeps what a cold boot draws", () => {
		expect(persisted(trpc("host.roster"))).toBe(true);
		expect(
			persisted(trpc("cloudWorkspace.list", { organizationId: "o" })),
		).toBe(true);
		expect(persisted(trpc("cloudWorkspace.gateOrigin"))).toBe(true);
		expect(persisted(trpc("page.counts", { pinnedIds: [] }))).toBe(true);
		expect(persisted(["tasks", "list"])).toBe(true);
		expect(persisted(["pull-request-detail", "pr-1"])).toBe(true);
		expect(persisted(["issue-detail", "issue-1"])).toBe(true);
		expect(persisted(["dashboard-sidebar", "pull-requests", "o", "m"])).toBe(
			true,
		);
		expect(persisted(["anything"], { persist: true })).toBe(true);
	});

	test("leaves archived cloud workspaces in memory", () => {
		expect(
			persisted(
				trpc("cloudWorkspace.list", { organizationId: "o", archived: true }),
			),
		).toBe(false);
	});

	test("leaves filtered page counts in memory", () => {
		expect(
			persisted(trpc("page.counts", { pinnedIds: [], search: "report" })),
		).toBe(false);
	});

	test("leaves other queries in memory", () => {
		expect(persisted(trpc("auth.session"))).toBe(false);
		expect(persisted(["host-service", "status"])).toBe(false);
		expect(persisted([{ scope: "x" }])).toBe(false);
	});
});
