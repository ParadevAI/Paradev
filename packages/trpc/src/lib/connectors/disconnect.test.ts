import { beforeEach, describe, expect, test } from "bun:test";
import { db, dbWs } from "@superset/db/client";
import { connections, type SelectConnection } from "@superset/db/schema";
import { eq, type SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { stub } from "../../../test/stub";
import * as release from "../../router/integration/google/release";
import * as proxy from "../../router/plugins/proxy";
import {
	disconnectConnections,
	disconnectGoogleConnections,
} from "./disconnect";

let stored: SelectConnection[];
let events: string[];
let selectQuery: ReturnType<PgDialect["sqlToQuery"]>;
let updateQuery: ReturnType<PgDialect["sqlToQuery"]>;
const dialect = new PgDialect();

stub(dbWs, {
	transaction: async (run: (tx: unknown) => unknown) => {
		const result = await run({
			select: () => ({
				from: () => ({
					where: (condition: SQL) => ({
						for: async (lock: string) => {
							expect(lock).toBe("update");
							selectQuery = dialect.sqlToQuery(condition);
							return stored
								.filter((row) => row.accessToken !== "")
								.map((row) => ({ ...row }));
						},
					}),
				}),
			}),
			update: () => ({
				set: (values: Partial<SelectConnection>) => ({
					where: async () => {
						stored = stored.map((row) => ({ ...row, ...values }));
						events.push("clear credentials");
					},
				}),
			}),
		});
		events.push("commit");
		return result;
	},
});
stub(db, {
	update: () => ({
		set: () => ({
			where: (condition: SQL) => ({
				returning: async () => {
					updateQuery = dialect.sqlToQuery(condition);
					return [{ id: "non-google" }];
				},
			}),
		}),
	}),
});
stub(proxy, {
	forgetUpstreamTools: (id: string) => events.push(`forget ${id}`),
});
stub(release, {
	releaseGoogleGrant: async (row: SelectConnection) => {
		expect(
			stored.every(
				(connection) =>
					connection.accessToken === "" && connection.refreshToken === null,
			),
		).toBe(true);
		expect(row.accessToken).toBe("encrypted-access");
		expect(row.refreshToken).toBe("encrypted-refresh");
		events.push(`release ${row.id}`);
	},
});

beforeEach(() => {
	stored = ["google-1", "google-2"].map((id) => ({
		id,
		accessToken: "encrypted-access",
		refreshToken: "encrypted-refresh",
		state: { provider: "google", gmail: { watchExpiresAt: 1 } },
	})) as unknown as SelectConnection[];
	events = [];
});

describe("Google credential removal", () => {
	test("preserves connection IDs for automation pins while clearing credentials before releasing grants", async () => {
		const result = await disconnectGoogleConnections([
			eq(connections.connectedByUserId, "user-1"),
			eq(connections.ownerKind, "user"),
		]);
		expect(result).toEqual([{ id: "google-1" }, { id: "google-2" }]);
		expect(selectQuery).toMatchObject({
			sql: '("connections"."connected_by_user_id" = $1 and "connections"."owner_kind" = $2 and "connections"."connector" = $3 and "connections"."access_token" <> $4)',
			params: ["user-1", "user", "google", ""],
		});
		expect(stored.map(({ id }) => id)).toEqual(["google-1", "google-2"]);
		expect(stored[0]).toMatchObject({
			accessToken: "",
			refreshToken: null,
			config: null,
			state: null,
			disconnectReason: "user",
		});
		expect(stored[0]?.disconnectedAt).toBeInstanceOf(Date);
		expect(events).toEqual([
			"clear credentials",
			"commit",
			"forget google-1",
			"forget google-2",
			"release google-1",
			"release google-2",
		]);
	});

	test("preserves the caller's selection and soft disconnects only other connectors", async () => {
		await disconnectConnections([eq(connections.id, "selected")], "user");
		expect(selectQuery).toMatchObject({
			sql: '("connections"."id" = $1 and "connections"."connector" = $2 and "connections"."access_token" <> $3)',
			params: ["selected", "google", ""],
		});
		expect(updateQuery).toMatchObject({
			sql: '("connections"."id" = $1 and "connections"."connector" <> $2)',
			params: ["selected", "google"],
		});
		expect(events).toContain("forget non-google");
	});
});
