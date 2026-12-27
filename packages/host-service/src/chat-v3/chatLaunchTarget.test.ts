import { expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { LiveSession } from "@superset/chat-runtime";
import { chatLaunchTarget, recordChatLaunch } from "./chatLaunchTarget";

test("a managed switch cannot launch a direct agent binary without the router wrapper", async () => {
	const session = { sessionId: "chat" } as LiveSession;
	const start = (key?: string) =>
		recordChatLaunch(session, "codex", {}, "/usr/bin/codex", "org", key);
	await expect(start("router:studio")).rejects.toThrow("router is unavailable");
	await start();
	expect(await chatLaunchTarget(session)).toEqual({
		kind: "local",
		selection: null,
	});
});

test("a local restart uses the chosen profile even if the default changed", async () => {
	const session = { sessionId: "chat" } as LiveSession;
	const profile = mkdtempSync(join(tmpdir(), "codex-profile-"));
	try {
		const env: NodeJS.ProcessEnv = {
			CODEX_HOME: "other",
			SUPERSET_DEFAULT_CODEX_HOME: "other",
		};
		await recordChatLaunch(
			session,
			"codex",
			env,
			"codex",
			"org",
			`local:${profile}`,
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
