import { describe, expect, test } from "bun:test";
import { prepareSql, testDatabaseUrl } from "./integration-db";

describe("testDatabaseUrl", () => {
	test("takes a database on this machine", () => {
		for (const url of [
			"postgres://postgres:postgres@localhost:5432/main",
			"postgres://postgres:postgres@127.0.0.1:55432/main",
		]) {
			expect(testDatabaseUrl(url).href).toBe(url);
		}
	});

	test("refuses a missing url and any other host", () => {
		expect(() => testDatabaseUrl(undefined)).toThrow();
		expect(() =>
			testDatabaseUrl("postgres://u:p@ep-x.us-east-2.aws.neon.tech/main"),
		).toThrow();
	});
});

test("each migration runs in its own transaction, in journal order, after the role and proxy setup", () => {
	const sql = prepareSql(new URL("postgres://postgres:it's@localhost/main"), [
		"CREATE TABLE a (id int);",
		"CREATE TABLE b (id int)",
	]);

	expect(sql.indexOf("PASSWORD 'it''s'")).toBeLessThan(
		sql.indexOf("neon_control_plane.endpoints"),
	);
	expect(
		sql.endsWith(
			"BEGIN;\nCREATE TABLE a (id int);\n;\nCOMMIT;\nBEGIN;\nCREATE TABLE b (id int)\n;\nCOMMIT;",
		),
	).toBe(true);
});
