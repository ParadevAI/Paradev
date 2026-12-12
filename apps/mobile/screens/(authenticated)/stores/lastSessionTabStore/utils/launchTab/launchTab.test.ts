import { expect, test } from "bun:test";
import {
	rememberLaunch,
	rememberSession,
	savedTab,
	settleLaunch,
} from "./launchTab";

const before = rememberSession(
	{ tabByWorkspace: {}, kindByWorkspace: {}, launchByWorkspace: {} },
	"w1",
	"old-chat",
	"chat",
	100,
);

test("a new chat left before it starts is the workspace's tab once its id arrives", () => {
	const launched = rememberLaunch(before, "w1", "launch-1", 100);
	expect(savedTab(launched, "w1")).toBeNull();

	const started = settleLaunch(launched, "w1", "launch-1", "chat-1");
	expect(savedTab(started, "w1")).toEqual({
		terminalId: "chat-1",
		kind: "chat",
	});
	expect(started.launchByWorkspace).toEqual({});
});

test("a launch whose chat never starts leaves no tab", () => {
	const launched = rememberLaunch(before, "w1", "launch-1", 100);
	const failed = settleLaunch(launched, "w1", "launch-1", null);
	expect(failed).toEqual({
		tabByWorkspace: {},
		kindByWorkspace: {},
		launchByWorkspace: {},
	});
});

test("a tab opened after the launch is kept when the launch settles", () => {
	const launched = rememberLaunch(before, "w1", "launch-1", 100);
	const moved = rememberSession(launched, "w1", "term-1", "terminal", 100);
	expect(settleLaunch(moved, "w1", "launch-1", "chat-1")).toBe(moved);
	expect(savedTab(moved, "w1")).toEqual({
		terminalId: "term-1",
		kind: "terminal",
	});
});
