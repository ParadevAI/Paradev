import { expect, test } from "bun:test";
import { db } from "@superset/db/client";
import { PgDialect } from "drizzle-orm/pg-core";
import { stub } from "../../../../test/stub";
import { pinnedGoldenRefs } from "./store";

let where = "";
stub(db, {
	selectDistinct: () => ({
		from: () => ({
			where: async (condition: Parameters<PgDialect["sqlToQuery"]>[0]) => {
				where = new PgDialect().sqlToQuery(condition).sql;
				return [{ goldenRef: "envb-image" }];
			},
		}),
	}),
});

test("a workspace pins its golden in any status: only the retire write lets it go", async () => {
	expect(await pinnedGoldenRefs("env_1")).toEqual(new Set(["envb-image"]));
	expect(where).toContain('"golden_ref" is not null');
	expect(where).not.toContain('"status"');
});
