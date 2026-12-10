import { describe, expect, mock, test } from "bun:test";
import { checkSavedBoxes, type StorageCheckDeps } from "./storage-check";

const savedBox = (n: number) => ({
	id: `ws_${n}`,
	organizationId: "org_1",
	providerSandboxId: `ws-box${n}`,
});

describe("checkSavedBoxes", () => {
	test("fails only the boxes whose files are gone", async () => {
		const states = {
			"ws-box1": "saved",
			"ws-box2": "expired",
			"ws-box3": "gone",
			"ws-box4": "unknown",
		} as const;
		const fail = mock<StorageCheckDeps["fail"]>(async () => {});

		const counts = await checkSavedBoxes({
			savedBoxes: async () => [1, 2, 3, 4, 5].map(savedBox),
			savedStateOf: async (name) => {
				if (name === "ws-box5") throw new Error("listing failed");
				return states[name as keyof typeof states];
			},
			fail,
		});

		expect(counts).toEqual({ checked: 5, expired: 1, gone: 1, unknown: 2 });
		expect(
			fail.mock.calls
				.map(([args]) => [args.box, args.reason, args.from])
				.sort(),
		).toEqual([
			["ws-box2", "snapshot_expired", ["asleep"]],
			["ws-box3", "sandbox_gone", ["asleep"]],
		]);
	});
});
