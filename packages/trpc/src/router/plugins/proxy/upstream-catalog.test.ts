import { expect, test } from "bun:test";
import { stub } from "../../../../test/stub";
import { upstreamTools } from "./upstream-catalog";
import * as upstreamClientModule from "./upstream-client";

let listings: Array<{
	token: string | undefined;
	settle: (outcome: "ok" | "rejected") => void;
}> = [];

stub(upstreamClientModule, {
	upstreamClient: (target: upstreamClientModule.UpstreamTarget) =>
		Promise.resolve({
			client: {
				listTools: () =>
					new Promise((resolve, reject) => {
						listings.push({
							token: target.headers.Authorization,
							settle: (outcome) =>
								outcome === "ok"
									? resolve({ tools: [] })
									: reject(Object.assign(new Error("401"), { code: 401 })),
						});
					}),
			},
			resumable: () => null,
			close: () => Promise.resolve(),
		}),
});

const target = (token: string) => ({
	url: "https://vendor.test/mcp",
	headers: { Authorization: token },
});

test("a request with newer credentials does not share a rejected older listing", async () => {
	listings = [];
	const older = upstreamTools("conn-1", "plugin", target("old"));
	const newer = upstreamTools("conn-1", "plugin", target("new"));
	await Promise.resolve();
	await Promise.resolve();

	expect(listings.map((listing) => listing.token)).toEqual(["old", "new"]);
	listings[0]?.settle("rejected");
	listings[1]?.settle("ok");
	await expect(older).rejects.toMatchObject({ code: 401 });
	await expect(newer).resolves.toEqual([]);
});
