import { expect, test } from "bun:test";
import { environments } from "@superset/db/schema";
import { tableRow, throughOutput } from "../../../test/table-row";
import { environmentRouter } from "./environment";

const COLUMNS =
	"id organizationId name provider sourceKind sourceRef region bundleSha version primaryRepositoryId scope machineSize config createdByUserId archivedAt createdAt updatedAt";

test("the environment procedures send these fields in this order, and no new column", () => {
	const extras = { repositories: [], projectIds: [], newColumn: "leak" };
	const { list, get, create, promote, update } = environmentRouter;
	const keysOf = (sent: unknown) => Object.keys(sent as object).join(" ");

	for (const nullables of ["set", "null"] as const) {
		const row = { ...tableRow(environments, nullables), ...extras };
		const detail = `${COLUMNS} repositories projectIds`;
		expect((throughOutput(list, [row]) as unknown[]).map(keysOf)).toEqual([
			detail,
		]);
		expect(keysOf(throughOutput(get, row))).toBe(detail);
		expect(
			keysOf(throughOutput(create, { ...row, primaryRepositoryId: "repo" })),
		).toBe(COLUMNS);
		expect(keysOf(throughOutput(promote, row))).toBe(COLUMNS);
		expect(keysOf(throughOutput(update, row))).toBe(COLUMNS);
	}
});
