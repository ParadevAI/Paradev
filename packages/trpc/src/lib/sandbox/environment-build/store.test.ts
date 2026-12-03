import { describe, expect, test } from "bun:test";
import { db } from "@superset/db/client";
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { stub } from "../../../../test/stub";
import { currentOverlayGolden } from "./store";

const row = {
	buildId: "build-1",
	goldenRef: "overlay-golden-1",
	snapshotId: "snap_1",
	bundleSha: "bundle-1",
	imageDigest: "sha256:env",
	region: "sfo1",
};
let rows: Array<Record<string, unknown>> = [];
let params: unknown[] = [];
stub(db, {
	select: () => ({
		from: () => ({
			innerJoin: () => ({
				where: (condition: SQL) => {
					params = new PgDialect().sqlToQuery(condition).params;
					return { orderBy: () => ({ limit: async () => rows }) };
				},
			}),
		}),
	}),
});

describe("currentOverlayGolden", () => {
	test("reads the newest release build, and none while a field is missing", async () => {
		rows = [row];
		expect(await currentOverlayGolden("env-1")).toEqual(row);
		expect(params).toEqual(["env-1", "release", "succeeded"]);
		rows = [{ ...row, snapshotId: null }];
		expect(await currentOverlayGolden("env-1")).toBeNull();
	});
});
