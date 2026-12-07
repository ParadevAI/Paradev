import { expect, mock, test } from "bun:test";
import {
	type CompleteDesktopSignInDeps,
	completeDesktopSignIn,
} from "./completeDesktopSignIn";

const params = {
	state: "s",
	protocol: "paradev",
	localCallback: "http://127.0.0.1:51741/auth/callback",
};

function deps(overrides: Partial<CompleteDesktopSignInDeps> = {}) {
	const release = mock(async () => {});
	return {
		release,
		deps: {
			getSession: mock(async () => ({
				userId: "user-a",
				activeOrganizationId: "org",
			})),
			hasBinding: mock(async () => true),
			claim: mock(async () => ({ release })),
			createSession: mock(async () => {}),
			clearBinding: mock(async () => {}),
			createToken: () => "tok",
			now: () => 0,
			...overrides,
		} satisfies CompleteDesktopSignInDeps,
	};
}

test("hands off one new session for the account the page showed", async () => {
	const { deps: d } = deps();
	const handOff = await completeDesktopSignIn(params, "user-a", d);
	const query = "token=tok&expiresAt=1970-01-31T00%3A00%3A00.000Z&state=s";
	expect(handOff).toEqual({
		url: `paradev://auth/callback?${query}`,
		localCallbackUrl: `http://127.0.0.1:51741/auth/callback?${query}`,
	});
	expect(d.createSession).toHaveBeenCalledWith({
		token: "tok",
		userId: "user-a",
		expiresAt: new Date(30 * 24 * 60 * 60 * 1000),
		activeOrganizationId: "org",
	});
	expect(d.clearBinding).toHaveBeenCalledTimes(1);
});

test("creates nothing for another account, a missing binding or a claimed one", async () => {
	for (const [expectedUserId, overrides] of [
		["user-b", {}],
		["user-a", { hasBinding: mock(async () => false) }],
		["user-a", { claim: mock(async () => null) }],
	] as const) {
		const { deps: d } = deps(overrides);
		expect(await completeDesktopSignIn(params, expectedUserId, d)).toBeNull();
		expect(d.createSession).not.toHaveBeenCalled();
		expect(d.clearBinding).not.toHaveBeenCalled();
	}
});

test("a failed insert releases the claim, keeps the binding and rethrows", async () => {
	const insertError = new Error("insert failed");
	const { deps: d, release } = deps({
		createSession: mock(async () => {
			throw insertError;
		}),
	});
	release.mockImplementation(async () => {
		throw new Error("release failed");
	});
	await expect(completeDesktopSignIn(params, "user-a", d)).rejects.toBe(
		insertError,
	);
	expect(release).toHaveBeenCalledTimes(1);
	expect(d.clearBinding).not.toHaveBeenCalled();
});

test("a failed cookie cleanup still hands off the created session", async () => {
	const { deps: d, release } = deps({
		clearBinding: mock(async () => {
			throw new Error("cookie delete failed");
		}),
	});
	const handOff = await completeDesktopSignIn(params, "user-a", d);
	expect(handOff?.url).toStartWith("paradev://auth/callback?token=tok");
	expect(release).not.toHaveBeenCalled();
});
