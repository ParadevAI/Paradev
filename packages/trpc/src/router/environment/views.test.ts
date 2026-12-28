import { expect, test } from "bun:test";
import { environments } from "@superset/db/schema";
import { getTableColumns } from "drizzle-orm";
import { toEnvironmentView } from "./views";

const VIEW_KEYS = [
	"id",
	"organizationId",
	"name",
	"provider",
	"sourceKind",
	"sourceRef",
	"region",
	"bundleSha",
	"version",
	"primaryRepositoryId",
	"scope",
	"machineSize",
	"config",
	"createdByUserId",
	"archivedAt",
	"createdAt",
	"updatedAt",
];

test("an environment view sends these fields and no new column", () => {
	const row = Object.fromEntries(
		Object.keys(getTableColumns(environments)).map((key) => [key, key]),
	) as unknown as typeof environments.$inferSelect;
	expect(Object.entries(toEnvironmentView(row))).toEqual(
		VIEW_KEYS.map((key) => [key, key]),
	);
});
