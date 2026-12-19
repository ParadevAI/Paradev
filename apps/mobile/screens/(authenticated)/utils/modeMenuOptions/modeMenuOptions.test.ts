import { expect, test } from "bun:test";
import { modeMenuOptions } from "./modeMenuOptions";

const translate = (message: { message?: string }) => message.message ?? "";

test("a picker offers desktop's three modes for Claude", () => {
	expect(
		modeMenuOptions(
			[
				{ id: "default", label: "Default" },
				{ id: "acceptEdits", label: "Accept Edits" },
				{ id: "plan", label: "Plan Mode" },
				{ id: "auto", label: "Auto" },
				{ id: "bypassPermissions", label: "Bypass Permissions" },
			],
			translate,
		).map((mode) => mode.label),
	).toEqual(["Ask for approval", "Approve for me", "Full access"]);
});

test("a mode we do not know keeps the agent's name", () => {
	expect(modeMenuOptions([{ id: "yolo", label: "Yolo" }], translate)).toEqual([
		{
			id: "yolo",
			label: "Yolo",
			description: "",
			icon: "options",
			unrestricted: false,
		},
	]);
});
