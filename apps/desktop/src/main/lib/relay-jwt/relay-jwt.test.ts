import { expect, test } from "bun:test";
import { createRelayJwtSource } from "./relay-jwt";

function source(stored: { sessionToken: string | null }) {
	const mints = new Map<
		string,
		ReturnType<typeof Promise.withResolvers<string>>
	>();
	let changeSession: (sessionToken: string | null) => void = () => {};
	let changeMembership = () => {};
	const relayJwt = createRelayJwtSource({
		loadSessionToken: async () => stored.sessionToken,
		mint: (sessionToken) => {
			const pending = Promise.withResolvers<string>();
			mints.set(sessionToken, pending);
			return pending.promise;
		},
		onSessionChange: (listener) => {
			changeSession = listener;
		},
		onMembershipChange: (listener) => {
			changeMembership = listener;
		},
	});
	const signInAs = (sessionToken: string | null) => {
		stored.sessionToken = sessionToken;
		changeSession(sessionToken);
	};
	const minted = async (sessionToken: string) => {
		while (!mints.has(sessionToken)) await Promise.resolve();
		return mints.get(sessionToken) as ReturnType<
			typeof Promise.withResolvers<string>
		>;
	};
	const forgetMint = (sessionToken: string) => mints.delete(sessionToken);
	return {
		relayJwt,
		signInAs,
		minted,
		forgetMint,
		joinOrganization: () => changeMembership(),
	};
}

test("a mint that ends after another account signed in is not handed out", async () => {
	const { relayJwt, signInAs, minted } = source({ sessionToken: "session-a" });

	const forA = relayJwt.get();
	const mintA = await minted("session-a");
	signInAs("session-b");
	mintA.resolve("jwt-a");

	expect(await forA).toBeNull();
	expect(relayJwt.peek()).toBeNull();
	(await minted("session-b")).resolve("jwt-b");
	expect(await relayJwt.get()).toBe("jwt-b");
	expect(relayJwt.peek()).toBe("jwt-b");
});

test("sign-out leaves no token, and a failed mint yields none", async () => {
	const { relayJwt, signInAs, minted } = source({ sessionToken: "session-a" });

	const first = relayJwt.get();
	(await minted("session-a")).resolve("jwt-a");
	expect(await first).toBe("jwt-a");

	signInAs(null);
	expect(relayJwt.peek()).toBeNull();
	expect(await relayJwt.get()).toBeNull();

	signInAs("session-c");
	const refused = relayJwt.get();
	(await minted("session-c")).reject(new Error("refused"));
	expect(await refused).toBeNull();
});

test("a membership change mints a new token for the same session", async () => {
	const { relayJwt, minted, forgetMint, joinOrganization } = source({
		sessionToken: "session-a",
	});
	const first = relayJwt.get();
	(await minted("session-a")).resolve("jwt-one-organization");
	expect(await first).toBe("jwt-one-organization");
	forgetMint("session-a");

	joinOrganization();
	const second = relayJwt.get();
	(await minted("session-a")).resolve("jwt-two-organizations");

	expect(await second).toBe("jwt-two-organizations");
});
