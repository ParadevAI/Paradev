import { expect, test } from "bun:test";
import { PGlite } from "@electric-sql/pglite";
import { db } from "@superset/db/client";
import { drizzle } from "drizzle-orm/pglite";
import { stub } from "../../../test/stub";
import { listPublicHandles } from "./queries";

const pg = new PGlite();
const local = drizzle({ client: pg, casing: "snake_case" });
stub(db, { select: local.select.bind(local) });

test("listPublicHandles ranks each profile as 1 + profiles with strictly more tokens", async () => {
	await pg.exec(`
		CREATE SCHEMA auth;
		CREATE TABLE auth.users (id text, deleted_at timestamptz);
		CREATE TABLE public_profiles (user_id text, handle text, last_published_at timestamptz, tokens bigint, visibility text, revoked_at timestamptz, flagged_at timestamptz);
		INSERT INTO auth.users VALUES ('a', NULL), ('b', NULL), ('c', NULL), ('d', NULL), ('e', NULL), ('f', '2026-12-01');
		INSERT INTO public_profiles VALUES
			('a', 'first', NULL, 300, 'public', NULL, NULL),
			('b', 'tied-one', NULL, 200, 'public', NULL, NULL),
			('c', 'tied-two', NULL, 200, 'public', NULL, NULL),
			('d', 'zero', NULL, 0, 'public', NULL, NULL),
			('e', 'hidden', NULL, 900, 'private', NULL, NULL),
			('f', 'deleted', NULL, 800, 'public', NULL, NULL);
	`);
	const ranks = Object.fromEntries(
		(await listPublicHandles()).map((row) => [row.handle, row.rank]),
	);
	expect(ranks).toEqual({ first: 1, "tied-one": 2, "tied-two": 2, zero: 4 });
});
