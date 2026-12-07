import { expect, test } from "bun:test";
import { parseDesktopSignInRequest } from "./desktopSignInRequest";

test("binds the state, protocol and exact loopback callback", () => {
	const callback = "http://127.0.0.1:51741/auth/callback";
	const request = parseDesktopSignInRequest({
		state: "s",
		protocol: "paradev",
		localCallback: callback,
	});
	expect(request?.binding).toEqual({
		state: "s",
		protocol: "paradev",
		localCallback: callback,
	});
	expect(request?.localCallbackUrl?.toString()).toBe(callback);
});

test("defaults the protocol the way older desktop builds expect", () => {
	for (const protocol of [undefined, ""]) {
		expect(
			parseDesktopSignInRequest({ state: "s", protocol })?.binding,
		).toEqual({ state: "s", protocol: "superset", localCallback: null });
	}
});

test("refuses a request without state or with a target that is not the app", () => {
	for (const params of [
		{},
		{ state: "" },
		{ state: "s", protocol: "https" },
		{ state: "s", localCallback: "https://example.test/auth/callback" },
		{ state: "s", localCallback: "http://127.0.0.1:1/other" },
		{ state: ["s", "t"] },
		{ state: "s", protocol: ["superset", "paradev"] },
		{ state: "s", localCallback: ["http://127.0.0.1:1/auth/callback"] },
	]) {
		expect(parseDesktopSignInRequest(params)).toBeUndefined();
	}
});
