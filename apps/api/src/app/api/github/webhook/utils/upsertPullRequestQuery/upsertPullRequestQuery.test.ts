import { expect, test } from "bun:test";
import { db } from "@superset/db/client";
import { upsertPullRequestQuery } from "./upsertPullRequestQuery";

test("an older pull_request delivery does not overwrite a newer stored row", () => {
	const updatedAt = "2026-01-01T00:00:00Z";
	const { sql, params } = upsertPullRequestQuery(
		db,
		{ id: "repo", organizationId: "org" },
		{
			number: 1,
			node_id: "node",
			head: { ref: "feature", sha: "abc" },
			base: { ref: "main" },
			title: "Title",
			html_url: "https://github.com/o/r/pull/1",
			user: null,
			state: "open",
			merged_at: null,
			closed_at: null,
			updated_at: updatedAt,
		},
	).toSQL();

	const guard = sql.match(
		/do update set .* where "github_pull_requests"\."updated_at" <= \$(\d+)$/,
	);
	expect(guard).not.toBeNull();
	expect(params[Number(guard?.[1]) - 1]).toEqual(
		new Date(updatedAt).toISOString(),
	);
});

test("a snapshot without diff stats keeps the stored ones", () => {
	const { sql } = upsertPullRequestQuery(
		db,
		{ id: "repo", organizationId: "org" },
		{
			number: 1,
			node_id: "node",
			head: { ref: "feature", sha: "abc" },
			base: { ref: "main" },
			title: "Title",
			html_url: "https://github.com/o/r/pull/1",
			user: null,
			state: "open",
			merged_at: null,
			closed_at: null,
			updated_at: "2026-01-01T00:00:00Z",
		},
	).toSQL();

	const update = sql.slice(sql.indexOf("do update set"));
	expect(update).toContain('"title"');
	expect(update).not.toContain('"additions"');
	expect(update).not.toContain('"changed_files"');
});
