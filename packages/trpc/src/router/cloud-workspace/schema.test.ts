import { expect, test } from "bun:test";
import { cloudWorkspaces } from "@superset/db/schema";
import superjson from "superjson";
import { tableRow, throughOutput } from "../../../test/table-row";
import { cloudWorkspaceRouter } from "./cloud-workspace";

const COLUMNS =
	"id organizationId name branch baseBranch provider providerSandboxId sandboxUrl status visibility environmentId hostVersion bootAgentCredentialDigest agentStatus agentStatusAt prompt description projectId deletedAt usageStopAt sandboxExpiresAt sandboxSessionId machineSize createdByUserId failureReason failedAt workspaceDrive version createdAt updatedAt";

test("the cloud workspace procedures send these fields in this order, and no new column", () => {
	const extras = {
		initialLaunch: null,
		createdBy: null,
		presence: [],
		tags: [],
		skippedChats: [],
		newColumn: "leak",
	};
	const rows = [
		{ ...tableRow(cloudWorkspaces, "set"), agentStatus: "working", ...extras },
		{
			...tableRow(cloudWorkspaces, "null"),
			failureReason: "queue_failed",
			...extras,
		},
	];
	const { list, create, rename, setTags } = cloudWorkspaceRouter;
	const listed = throughOutput(list, rows);
	const keysOf = (sent: unknown) => Object.keys(sent as object).join(" ");

	expect((listed as unknown[]).map(keysOf)).toEqual(
		rows.map(() => `${COLUMNS} createdBy presence tags`),
	);
	expect(superjson.serialize(listed).meta?.referentialEqualities).toMatchObject(
		{
			"0.presence": ["1.presence"],
		},
	);
	for (const row of rows) {
		expect(keysOf(throughOutput(create, row))).toBe(
			`${COLUMNS} initialLaunch createdBy presence tags skippedChats`,
		);
		expect(keysOf(throughOutput(rename, row))).toBe(COLUMNS);
		expect(keysOf(throughOutput(setTags, row))).toBe(`${COLUMNS} tags`);
	}
});
