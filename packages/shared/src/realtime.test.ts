import { expect, test } from "bun:test";
import { parseRealtimeNudgeMessage } from "./realtime";

test("keeps environment policy changes when a newer server includes unknown nudges", () => {
	const message = parseRealtimeNudgeMessage(
		JSON.stringify({ type: "nudge", kinds: ["future", "environments"] }),
	);
	expect(message?.kinds).toEqual(["environments"]);
});
