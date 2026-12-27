import { expect, test } from "bun:test";
import { dataUrlFile } from "./dataUrlFile";

test("rebuilds the file a base64 data URL holds, under the given name and type", async () => {
	const file = dataUrlFile(
		"data:application/octet-stream;base64,iVBORw0KGgo=",
		"shot.png",
		"image/png",
	);
	expect(file.name).toBe("shot.png");
	expect(file.type).toBe("image/png");
	expect([...new Uint8Array(await file.arrayBuffer())]).toEqual([
		0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
	]);
});
