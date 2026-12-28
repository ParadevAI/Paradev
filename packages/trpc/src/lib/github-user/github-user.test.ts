import { describe, expect, test } from "bun:test";
import { db } from "@superset/db/client";
import { setTestEnv } from "../../../test/env";
import { stub } from "../../../test/stub";
import { env } from "../../env";
import {
	completeGithubUserConnection,
	githubUserAuthorizeUrl,
	githubUserTokenIsFresh,
} from "./github-user";

describe("githubUserTokenIsFresh", () => {
	test("a token a scheduled rule refresh finds (at most 45 min left) is renewed", () => {
		const now = Date.parse("2026-11-19T12:00:00Z");
		const minutes = (n: number) => new Date(now + n * 60_000);
		expect(githubUserTokenIsFresh(minutes(25), now)).toBe(false);
		expect(githubUserTokenIsFresh(minutes(45), now)).toBe(false);
		expect(githubUserTokenIsFresh(minutes(51), now)).toBe(true);
		expect(githubUserTokenIsFresh(null, now)).toBe(true);
	});
});

setTestEnv({ SECRETS_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString("base64") });
stub(env, { GH_APP_CLIENT_ID: "fixture", GH_APP_CLIENT_SECRET: "fixture" });
stub(db.query.accountBanEvents, {
	findFirst: async () => ({ banned: false, createdAt: new Date() }),
});
test("a pending GitHub connection cannot be completed after a ban is lifted", async () => {
	const state = new URL(
		githubUserAuthorizeUrl(crypto.randomUUID()),
	).searchParams.get("state");
	if (!state) throw Error("No state");
	await expect(
		completeGithubUserConnection({ code: "fixture", state }),
	).rejects.toThrow("The GitHub sign-in link is invalid");
});
