import { expect, test } from "bun:test";
import { deriveTimeline } from "@superset/chat/core";
import { chatRows } from "../../../utils/chatRows";
import { launchTranscript } from "./launchTranscript";

test("a launch reads as the sent prompt with the agent working", () => {
	const rows = chatRows(deriveTimeline(launchTranscript("Say hello", 1)), [], {
		awaitingBackground: false,
		live: false,
	});
	expect(rows.map((row) => row.kind)).toEqual(["item", "working"]);
	expect(rows[0]?.kind === "item" && rows[0].item.kind).toBe("user_message");
});
