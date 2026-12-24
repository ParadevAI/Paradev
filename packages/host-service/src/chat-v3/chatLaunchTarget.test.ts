import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { LiveSession } from "@superset/chat-runtime";
import type { HostDb } from "../db";
import {
	chatLaunchTarget,
	recordChatLaunch,
	withChatAccount,
} from "./chatLaunchTarget";

test("a managed switch cannot launch a direct agent binary without the router wrapper", async () => {
	const db = {} as HostDb;
	const session = { sessionId: "chat" } as LiveSession;
	const start = () =>
		recordChatLaunch(db, session, "codex", {}, "/usr/bin/codex", "org");
	await expect(
		withChatAccount(db, session.sessionId, "router:studio", start),
	).rejects.toThrow("router is unavailable");
	await start();
	expect(await chatLaunchTarget(session)).toEqual({
		kind: "local",
		selection: null,
	});
});

test("a local restart uses the chosen profile even if the default changed", async () => {
	const db = {} as HostDb;
	const session = { sessionId: "chat" } as LiveSession;
	const profile = mkdtempSync(join(tmpdir(), "codex-profile-"));
	try {
		const env: NodeJS.ProcessEnv = {
			CODEX_HOME: "other",
			SUPERSET_DEFAULT_CODEX_HOME: "other",
		};
		await withChatAccount(db, session.sessionId, `local:${profile}`, () =>
			recordChatLaunch(db, session, "codex", env, "codex", "org"),
		);
		expect(env.CODEX_HOME).toBe(profile);
		expect(env.SUPERSET_CHAT_ACCOUNT).toBe("local");
		expect(await chatLaunchTarget(session)).toEqual({
			kind: "local",
			selection: profile,
		});
	} finally {
		rmSync(profile, { recursive: true, force: true });
	}
});
