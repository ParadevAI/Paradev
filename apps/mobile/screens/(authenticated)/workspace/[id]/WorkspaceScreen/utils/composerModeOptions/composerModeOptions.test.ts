import { describe, expect, it } from "bun:test";
import type { MessageDescriptor } from "@lingui/core";
import { composerModeOptions } from "./composerModeOptions";

const english = (descriptor: MessageDescriptor) => descriptor.message ?? "";

describe("composerModeOptions", () => {
	it("names the approval levels like desktop and hides plan and edit modes", () => {
		const options = composerModeOptions(
			[
				{ id: "default", label: "Default" },
				{ id: "acceptEdits", label: "Accept Edits" },
				{ id: "plan", label: "Plan Mode" },
				{ id: "auto", label: "Auto" },
				{ id: "bypassPermissions", label: "Bypass Permissions" },
			],
			english,
		);
		expect(options).toEqual([
			{ id: "default", label: "Ask for approval", symbol: "pause.fill" },
			{ id: "auto", label: "Approve for me", symbol: "play.fill" },
			{ id: "bypassPermissions", label: "Full access", symbol: "forward.fill" },
		]);
	});

	it("keeps the agent's own label for a mode it does not know", () => {
		const options = composerModeOptions(
			[
				{ id: "read-only", label: "Read Only" },
				{ id: "yolo", label: "Yolo" },
			],
			english,
		);
		expect(options[1]).toEqual({
			id: "yolo",
			label: "Yolo",
			symbol: "slider.horizontal.3",
		});
	});

	it("offers no menu when fewer than two modes are left", () => {
		expect(
			composerModeOptions(
				[
					{ id: "default", label: "Default" },
					{ id: "plan", label: "Plan" },
					{ id: "workspace-write", label: "Workspace write" },
				],
				english,
			),
		).toEqual([]);
	});
});
