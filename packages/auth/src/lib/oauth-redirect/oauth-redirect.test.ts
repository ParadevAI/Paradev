import { expect, test } from "bun:test";
import { devCliRedirectUris, normalizeLocalhostUri } from "./oauth-redirect";

test("the seeded CLI accepts the same paste callback as authorization and exchange", () => {
	const web = "http://localhost:9780";
	const callback = normalizeLocalhostUri(`${web}/cli/auth/code`);
	expect(callback).toBe("http://127.0.0.1:9780/cli/auth/code");
	expect(
		devCliRedirectUris([
			web,
			"http://127.0.0.1:9780",
			"https://app.paradev.com",
		]),
	).toEqual([callback, "https://app.paradev.com/cli/auth/code"]);
});
