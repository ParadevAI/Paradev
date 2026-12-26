import { expect, test } from "bun:test";
import { sessionKeyFromCookie } from "./sessionKey";

test("the key is the session cookie's value, whatever else the cookie holds", () => {
	expect(
		sessionKeyFromCookie(
			"__Secure-better-auth.session_data=cache1; __Secure-better-auth.session_token=abc.sig%3D",
		),
	).toBe("abc.sig%3D");
	expect(sessionKeyFromCookie("better-auth.session_token=dev")).toBe("dev");
	expect(sessionKeyFromCookie("better-auth.session_data=cache1")).toBeNull();
	expect(sessionKeyFromCookie("")).toBeNull();
	expect(sessionKeyFromCookie(null)).toBeNull();
});
