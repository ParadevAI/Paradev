import { expect, test } from "bun:test";
import { makeSignature } from "better-auth/crypto";
import { consentResources } from "./oauth-resources";

test("an unsigned marker cannot enable resource display on a pre-upgrade link", async () => {
	const secret = "consent-rollout-test";
	const params = {
		ba_param: ["ba_param", "exp", "resource"],
		exp: String(Math.floor(Date.now() / 1000) + 60),
		resource: "https://api.example.com/mcp",
	};
	const query = new URLSearchParams();
	for (const name of params.ba_param) query.append("ba_param", name);
	query.set("exp", params.exp);
	query.set("resource", params.resource);
	const sig = await makeSignature(query.toString(), secret);

	expect(
		await consentResources(
			{ ...params, sig, paradev_resource_binding: "1" },
			secret,
		),
	).toEqual([]);
});
