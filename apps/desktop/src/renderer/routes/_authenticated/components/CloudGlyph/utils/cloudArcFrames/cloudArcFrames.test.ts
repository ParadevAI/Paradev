import { expect, test } from "bun:test";
import { buildCloudArcFrames, CLOUD_OUTLINE } from "./cloudArcFrames";

const startOf = (subpath: string) =>
	subpath.split(/[LA]/)[0].split(" ").map(Number);

test("the outline is the cloud shape drawn in absolute commands", () => {
	expect(CLOUD_OUTLINE).toBe(
		"M4.5 12.5L11.5 12.5A3 3 0 0 0 11.9 6.53A4 4 0 0 0 4.2 7.6A2.5 2.5 0 0 0 4.5 12.5Z",
	);
});

test("each frame is one dash that starts where stroke-dashoffset would put it", () => {
	const subpaths = buildCloudArcFrames({
		frames: 4,
		frameWidth: 0,
		dashFraction: 0.26,
	})
		.split("M")
		.filter(Boolean);

	expect(subpaths).toHaveLength(4);
	expect(subpaths[0]).toStartWith("4.5 12.5L11.5 12.5A3 3 0 0 0 ");
	// Chromium getPointAtLength() on the outline at 25% and 75% of its length.
	const [x1, y1] = startOf(subpaths[1]);
	expect(x1).toBeCloseTo(12.834, 2);
	expect(y1).toBeCloseTo(12.176, 2);
	const [x3, y3] = startOf(subpaths[3]);
	expect(x3).toBeCloseTo(4.616, 2);
	expect(y3).toBeCloseTo(6.183, 2);
});

test("frame i is moved right by i frame widths", () => {
	const still = buildCloudArcFrames({
		frames: 3,
		frameWidth: 0,
		dashFraction: 0.26,
	});
	const strip = buildCloudArcFrames({
		frames: 3,
		frameWidth: 16,
		dashFraction: 0.26,
	});
	const [x, y] = startOf(still.split("M")[3]);
	const [movedX, movedY] = startOf(strip.split("M")[3]);
	expect(movedX).toBeCloseTo(x + 32, 3);
	expect(movedY).toBe(y);
});

test("a dash that passes the start of the outline stays one subpath", () => {
	const last = buildCloudArcFrames({
		frames: 10,
		frameWidth: 0,
		dashFraction: 0.26,
	})
		.split("M")
		.filter(Boolean)[9];
	expect(last).toEndWith("A2.5 2.5 0 0 0 4.5 12.5L9.866 12.5");
	expect(last).not.toContain("Z");
});
