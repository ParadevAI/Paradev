import { describe, expect, it } from "bun:test";
import { blankWorkspaceLaunch } from "./blankWorkspaceSurface";

describe("blankWorkspaceLaunch", () => {
	it("opens a terminal for pre-capabilities presets when hostStartsChats is false", () => {
		expect(
			blankWorkspaceLaunch({
				chatRequested: true,
				hostSupportsChat: true,
				hostVersion: "1.36.0",
				presetId: "claude",
				modeId: "plan",
			}),
		).toEqual({ kind: "terminal" });
		expect(
			blankWorkspaceLaunch({
				chatRequested: true,
				hostSupportsChat: true,
				hostVersion: null,
				presetId: "claude",
				modeId: "plan",
			}),
		).toEqual({ kind: "terminal" });
	});

	it("rejects fx with narrower modes when the host cannot start chat", () => {
		expect(
			blankWorkspaceLaunch({
				chatRequested: true,
				hostSupportsChat: false,
				hostVersion: "1.36.0",
				presetId: "fx",
				modeId: "ask",
			}),
		).toEqual({ kind: "error" });
		expect(
			blankWorkspaceLaunch({
				chatRequested: true,
				hostSupportsChat: true,
				hostVersion: null,
				presetId: "fx",
				modeId: "ask",
			}),
		).toEqual({ kind: "error" });
	});

	it("falls back to a terminal for fx full-access on older hosts", () => {
		expect(
			blankWorkspaceLaunch({
				chatRequested: true,
				hostSupportsChat: false,
				hostVersion: "1.36.0",
				presetId: "fx",
				modeId: "full-access",
			}),
		).toEqual({ kind: "terminal" });
	});

	it("starts an fx chat with its remembered mode on a supporting 2.x host", () => {
		expect(
			blankWorkspaceLaunch({
				chatRequested: true,
				hostSupportsChat: true,
				hostVersion: "2.1.0",
				presetId: "fx",
				modeId: "ask",
			}),
		).toEqual({ kind: "chat", modeId: "ask" });
	});
});
