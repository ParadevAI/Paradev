import { describe, expect, it } from "bun:test";
import { type SetupChat, setupNotice } from "./setupNotice";

const CREATOR = "user-1";
const TEAMMATE = "user-2";
const NOT_BUILT = { id: "e1", sourceKind: "image", createdByUserId: CREATOR };
const BUILT = { ...NOT_BUILT, sourceKind: "fork" };

const EMPTY_CHAT: SetupChat = {
	targetEnvironmentId: null,
	turnRunning: false,
	waitsForUser: false,
	hasMessages: false,
};
const SETUP_CHAT: SetupChat = {
	targetEnvironmentId: "e1",
	turnRunning: true,
	waitsForUser: false,
	hasMessages: true,
};
const OTHER_CHAT: SetupChat = { ...SETUP_CHAT, targetEnvironmentId: null };

describe("setupNotice", () => {
	it("offers setup to the creator in a chat that has no messages", () => {
		expect(setupNotice(NOT_BUILT, CREATOR)).toBe("offer");
		expect(setupNotice(NOT_BUILT, CREATOR, EMPTY_CHAT)).toBe("offer");
	});

	it("shows the working notice while the setup turn runs", () => {
		expect(setupNotice(NOT_BUILT, CREATOR, SETUP_CHAT)).toBe("running");
	});

	it("shows nothing while the setup turn waits for the user", () => {
		expect(
			setupNotice(NOT_BUILT, CREATOR, { ...SETUP_CHAT, waitsForUser: true }),
		).toBe(null);
	});

	it("shows nothing after the setup turn ended with no build", () => {
		expect(
			setupNotice(NOT_BUILT, CREATOR, { ...SETUP_CHAT, turnRunning: false }),
		).toBe(null);
	});

	it("shows nothing after the environment has a build", () => {
		expect(setupNotice(BUILT, CREATOR)).toBe(null);
		expect(setupNotice(BUILT, CREATOR, SETUP_CHAT)).toBe(null);
	});

	it("does not offer setup in another chat that has messages", () => {
		expect(setupNotice(NOT_BUILT, CREATOR, OTHER_CHAT)).toBe(null);
		expect(
			setupNotice(NOT_BUILT, CREATOR, { ...OTHER_CHAT, turnRunning: false }),
		).toBe(null);
	});

	it("does not take a setup prompt for another environment as the setup of this box", () => {
		const chat = { ...SETUP_CHAT, targetEnvironmentId: "e2" };
		expect(setupNotice(NOT_BUILT, CREATOR, chat)).toBe(null);
	});

	it("shows a teammate the working notice and never the offer", () => {
		expect(setupNotice(NOT_BUILT, TEAMMATE, SETUP_CHAT)).toBe("running");
		expect(setupNotice(NOT_BUILT, TEAMMATE, EMPTY_CHAT)).toBe(null);
		expect(setupNotice(NOT_BUILT, undefined)).toBe(null);
	});

	it("shows nothing in a workspace that has no environment", () => {
		expect(setupNotice(null, CREATOR, SETUP_CHAT)).toBe(null);
		expect(setupNotice(null, CREATOR, EMPTY_CHAT)).toBe(null);
	});
});
