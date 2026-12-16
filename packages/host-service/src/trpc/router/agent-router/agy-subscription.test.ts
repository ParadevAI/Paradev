import { expect, test } from "bun:test";
import { parseAgyAuth } from "../usage/agy-quota";
import { agySubscriptionBody } from "./agy-subscription";

test("the router gets the machine's Antigravity refresh token as a subscription", async () => {
	const body = await agySubscriptionBody(
		"work",
		async () => ({
			token: { access_token: "ya29.short", refresh_token: " 1//refresh " },
			email: "martin@example.com",
		}),
		"darwin",
	);

	expect(body).toEqual({
		agent: "agy",
		kind: "subscription",
		token: "1//refresh",
		email: "martin@example.com",
		label: "work",
	});
});

test("a machine with no Antigravity refresh token sends nothing", async () => {
	await expect(
		agySubscriptionBody(
			null,
			async () => ({ token: { access_token: "ya29.short" } }),
			"darwin",
		),
	).rejects.toMatchObject({ code: "PRECONDITION_FAILED" });
	await expect(
		agySubscriptionBody(null, async () => null, "darwin"),
	).rejects.toThrow(/Run `agy`/);
});

test("off macOS the keychain is not read and the reason says so", async () => {
	let read = false;
	await expect(
		agySubscriptionBody(
			null,
			async () => {
				read = true;
				return { token: { refresh_token: "1//r" } };
			},
			"linux",
		),
	).rejects.toThrow(/only on macOS/);
	expect(read).toBe(false);
});

test("the keychain secret is read in plain and go-keyring base64 form", () => {
	const json = JSON.stringify({ token: { refresh_token: "1//r" } });
	expect(parseAgyAuth(json)?.token?.refresh_token).toBe("1//r");
	expect(
		parseAgyAuth(`go-keyring-base64:${Buffer.from(json).toString("base64")}\n`)
			?.token?.refresh_token,
	).toBe("1//r");
	expect(parseAgyAuth("not json")).toBeNull();
});
