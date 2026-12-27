import { expect, test } from "bun:test";
import { chatTimingUrl } from "./chatTimingUrl";

test("the line goes to the dev server the bundle came from", () => {
	expect(
		chatTimingUrl({
			hostUri: "192.168.1.5:8082",
			label: "transcript live rows=3 committed",
			at: 1_500,
			ms: 500,
		}),
	).toBe(
		"http://192.168.1.5:8082/__chat-timing?label=transcript+live+rows%3D3+committed&at=1500&ms=500",
	);
});

test("with no dev server host, the line goes to localhost:8081", () => {
	expect(
		chatTimingUrl({ hostUri: undefined, label: "x", at: 1, ms: null }),
	).toBe("http://localhost:8081/__chat-timing?label=x&at=1");
});
