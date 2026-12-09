import { describe, expect, mock, test } from "bun:test";
import { FEATURE_FLAGS } from "@superset/shared/constants";
import { loadTriggerFlagPayload } from "./loadTriggerFlagPayload";

const session = async () => ({
	user: { id: "user-1", email: "dev@local.test" },
});

describe("loadTriggerFlagPayload", () => {
	test("reads the flag for the user of the given session", async () => {
		const getSession = mock(session);
		const readFlagPayload = mock(async () => ["github"]);

		expect(
			await loadTriggerFlagPayload({ getSession, readFlagPayload }),
		).toEqual(["github"]);
		expect(getSession).toHaveBeenCalledTimes(1);
		expect(readFlagPayload).toHaveBeenCalledWith(
			FEATURE_FLAGS.AUTOMATION_EVENT_TRIGGERS,
			"user-1",
			undefined,
			{ personProperties: { email: "dev@local.test" } },
		);
	});

	test("a failed flag lookup reads as no payload", async () => {
		const error = mock(() => {});
		const original = console.error;
		console.error = error;
		try {
			expect(
				await loadTriggerFlagPayload({
					getSession: session,
					readFlagPayload: () => Promise.reject(new Error("down")),
				}),
			).toBeUndefined();
		} finally {
			console.error = original;
		}
		expect(error).toHaveBeenCalledTimes(1);
	});
});
