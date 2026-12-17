import { expect, test } from "bun:test";
import type { UsageLogins } from "../../hooks/useHostUsageLogins";
import { newProfileDir } from "./newProfileDir";

test("skips profile dirs that already hold a login", () => {
	const logins = {
		homeDir: "/home/alex",
		claude: [],
		codex: [{ home: "/home/alex/.codex" }, { home: "/home/alex/.codex-2" }],
	} as unknown as UsageLogins;
	expect(newProfileDir("codex", logins)).toBe("/home/alex/.codex-3");
	expect(newProfileDir("claude", logins)).toBe("/home/alex/.claude-2");
});
