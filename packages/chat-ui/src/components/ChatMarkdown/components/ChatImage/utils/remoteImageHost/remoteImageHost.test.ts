import { describe, expect, test } from "bun:test";
import { remoteImageHost } from "./remoteImageHost";

const APP = "file:///Applications/Paradev.app/index.html";
const DEV = "http://localhost:5173/";

describe("remoteImageHost", () => {
	test.each([
		["https://img.example.com/a.png?d=1", "img.example.com"],
		["HTTP://Example.com:8080/x", "example.com:8080"],
		["//cdn.example.com/a.png", "cdn.example.com"],
		["/\\evil.example.com/a.png", "evil.example.com"],
	])("%s is remote", (src, host) => {
		expect(remoteImageHost(src, APP)).toBe(host);
	});

	test("a file URL with a host is remote", () => {
		expect(remoteImageHost("file://server/share/a.png", APP)).toBe("server");
	});

	test.each([
		"data:image/png;base64,AAAA",
		"blob:http://localhost:5173/1234",
		"./screenshot.png",
		"assets/logo.svg",
		"file:///Users/me/shot.png",
		"",
		undefined,
	])("%s loads from this machine", (src) => {
		expect(remoteImageHost(src, APP)).toBeNull();
	});

	test("a relative path on the dev server's origin is local", () => {
		expect(remoteImageHost("assets/logo.svg", DEV)).toBeNull();
	});

	test("an absolute URL to the dev server's port is still remote", () => {
		expect(remoteImageHost("http://localhost:5173/x.png", DEV)).toBe(
			"localhost:5173",
		);
	});
});
