import { describe, expect, it } from "bun:test";
import { ghostOffsetToPointer } from "./ghostAtPointer";

describe("ghostOffsetToPointer", () => {
	it("moves a ghost drawn at the top of a lane down to a header lower in it", () => {
		expect(
			ghostOffsetToPointer({ pointerY: 360, ghostTop: 246, ghostHeight: 28 }),
		).toBe(100);
	});

	it("leaves a ghost that is already centred on the pointer", () => {
		expect(
			ghostOffsetToPointer({ pointerY: 132, ghostTop: 118, ghostHeight: 28 }),
		).toBe(0);
	});
});
