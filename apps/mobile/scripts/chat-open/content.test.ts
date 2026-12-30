import { expect, test } from "bun:test";
import { durableEventSchema } from "@superset/chat/protocol";
import { chatEvents, firstPageBytes, SIZES } from "./content";

test("a p90 chat has production's item count and first-page size, in valid events", () => {
	const events = chatEvents("p90");
	const items = events.filter(({ event }) => event.type === "item");

	expect(items).toHaveLength(SIZES.p90.items);
	expect(firstPageBytes(events) / 1024 / SIZES.p90.pageKb).toBeCloseTo(1, 1);
	expect(
		events.every(({ event }) => durableEventSchema.safeParse(event).success),
	).toBe(true);
});
