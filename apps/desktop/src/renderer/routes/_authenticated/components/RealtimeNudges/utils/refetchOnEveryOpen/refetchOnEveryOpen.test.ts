import { expect, test } from "bun:test";
import { REALTIME_NUDGE_KINDS } from "@superset/shared/realtime";
import { refetchOnEveryOpen } from "./refetchOnEveryOpen";

test("refetches every nudged list on each open, the first one included", () => {
	const socket = new EventTarget();
	const calls: unknown[] = [];
	refetchOnEveryOpen(socket, (kinds) => calls.push(kinds));
	socket.dispatchEvent(new Event("open"));
	expect(calls).toEqual([REALTIME_NUDGE_KINDS]);
	socket.dispatchEvent(new Event("open"));
	expect(calls).toHaveLength(2);
});
