import { expect, test } from "bun:test";
import { groupMoveChats } from "./groupMoveChats";

test("a refused chat keeps its reason but only attempted transfers get destination panes", () => {
	const chat = (id: string) => ({ chatSessionId: id, title: id });
	const unsupported = { ...chat("one"), reason: "unsupported_agent" };
	const changed = {
		...chat("two"),
		reason: "The chat changed after it was packed",
	};
	const failed = { ...chat("three"), reason: "failed" };
	const skipped = [
		unsupported,
		{ ...chat("empty"), reason: "not_started" },
		{ ...chat("pack"), reason: "failed" },
	];
	const result = groupMoveChats(
		{ chats: [chat("two"), chat("three"), chat("four")], skipped },
		[changed, failed],
	);
	expect(result.stayed).toEqual([unsupported, skipped[2], changed]);
	expect(result.panes).toEqual([chat("three"), chat("four")]);
	expect(result.release).toEqual(["two", "three"]);
});
