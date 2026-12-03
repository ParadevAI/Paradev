import { describe, expect, test } from "bun:test";
import { isPersistedCloudWorkspaceList } from "./isPersistedCloudWorkspaceList";

const key = (input?: object) => [
	["cloudWorkspace", "list"],
	{ input, type: "query" },
];

describe("isPersistedCloudWorkspaceList", () => {
	test("keeps the active list the sidebar draws on boot", () => {
		expect(isPersistedCloudWorkspaceList(key({ organizationId: "o" }))).toBe(
			true,
		);
		expect(
			isPersistedCloudWorkspaceList(
				key({ organizationId: "o", archived: false }),
			),
		).toBe(true);
	});

	test("drops the archived list", () => {
		expect(
			isPersistedCloudWorkspaceList(
				key({ organizationId: "o", archived: true }),
			),
		).toBe(false);
	});
});
