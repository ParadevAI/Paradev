import { describe, expect, test } from "bun:test";
import { parseBundleManifest } from "./types";

const base = {
	version: 1,
	harnessSessionId: "session-1",
	sourceCwd: "/workspace",
	sourceDir: "/home/ubuntu/.claude/projects/-workspace",
} as const;

describe("parseBundleManifest", () => {
	test("keeps the chat's mode and model, and drops values it cannot trust", () => {
		expect(
			parseBundleManifest({
				...base,
				selections: { modeId: "bypassPermissions", modelId: 42 },
			}),
		).toEqual({ ...base, selections: { modeId: "bypassPermissions" } });
		expect(parseBundleManifest({ ...base, selections: "full" })).toEqual(base);
	});

	test("keeps what a side chat is, and drops one without a mode", () => {
		const sideChat = { modeId: "plan", title: "Fix the build" };
		expect(parseBundleManifest({ ...base, sideChat })).toEqual({
			...base,
			sideChat,
		});
		expect(
			parseBundleManifest({ ...base, sideChat: { title: "no mode" } }),
		).toEqual(base);
	});

	test("keeps how a chat goes on at the destination, and drops what it cannot read", () => {
		expect(
			parseBundleManifest({
				...base,
				continuation: {
					cut: true,
					chatOnly: true,
					note: "Run the tests",
					other: 1,
				},
			}),
		).toEqual({
			...base,
			continuation: { cut: true, chatOnly: true, note: "Run the tests" },
		});
		expect(
			parseBundleManifest({ ...base, continuation: { cut: "yes", note: 3 } }),
		).toEqual({ ...base, continuation: {} });
		expect(parseBundleManifest({ ...base, continuation: "yes" })).toEqual(base);
	});
});
