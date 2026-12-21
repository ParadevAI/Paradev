import { expect, test } from "bun:test";
import {
	cloudWorkspaces,
	type SelectCloudWorkspace,
} from "@superset/db/schema";
import { getTableColumns } from "drizzle-orm";
import { toCloudWorkspaceListItem } from "./views";

const LIST_ITEM_KEYS = [
	"id",
	"organizationId",
	"name",
	"branch",
	"baseBranch",
	"provider",
	"providerSandboxId",
	"sandboxUrl",
	"status",
	"visibility",
	"environmentId",
	"hostVersion",
	"bootAgentCredentialDigest",
	"agentStatus",
	"agentStatusAt",
	"prompt",
	"description",
	"projectId",
	"deletedAt",
	"usageStopAt",
	"sandboxExpiresAt",
	"sandboxSessionId",
	"machineSize",
	"createdByUserId",
	"failureReason",
	"failedAt",
	"workspaceDrive",
	"version",
	"createdAt",
	"updatedAt",
];

test("a cloud workspace list item sends these fields and no new column", () => {
	const row = Object.fromEntries(
		Object.keys(getTableColumns(cloudWorkspaces)).map((key) => [key, key]),
	) as unknown as SelectCloudWorkspace;
	expect(Object.entries(toCloudWorkspaceListItem(row))).toEqual(
		LIST_ITEM_KEYS.map((key) => [key, key]),
	);
});
