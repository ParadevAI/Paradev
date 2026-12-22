import { afterEach, expect, test } from "bun:test";
import { TELEMETRY_HEADER } from "@superset/shared/constants";
import { forgetJwt, rememberJwt, setAuthToken } from "./auth-client";
import {
	awaitHostServiceSecret,
	getHostServiceHeaders,
	getHostServiceWsToken,
	hasOrAwaitsHostServiceSecret,
	holdForHostServiceSecret,
	removeHostServiceSecret,
	resolveHostServiceHeaders,
	resolveHostServiceWsToken,
	setHostServiceSecret,
} from "./host-service-auth";
import { setTelemetryEnabled } from "./telemetry";

const RELAY_HOST_URL = "https://relay.example/hosts/org:machine";
const LOCAL_HOST_URL = "http://127.0.0.1:4879";
const CREATING_URL = "https://ws-1-4879.gate.example";
const FAILING_URL = "https://ws-2-4879.gate.example";
const OPENED_URL = "https://ws-3-4879.gate.example";

function setJwt(token: string): void {
	setAuthToken("session");
	rememberJwt("session", token);
}

afterEach(() => {
	setTelemetryEnabled(true);
	forgetJwt();
	setAuthToken(null);
	removeHostServiceSecret(LOCAL_HOST_URL);
	removeHostServiceSecret(CREATING_URL);
	removeHostServiceSecret(OPENED_URL);
});

test("a relay call sends the token the refresh produced", async () => {
	setJwt("stale");

	const headers = await resolveHostServiceHeaders(
		RELAY_HOST_URL,
		async () => {
			setJwt("fresh");
		},
		() => true,
	);

	expect(headers.Authorization).toBe("Bearer fresh");
});

test("a host reached with its own secret does not wait on a refresh", async () => {
	setHostServiceSecret(LOCAL_HOST_URL, "secret");
	let refreshed = false;

	const headers = await resolveHostServiceHeaders(LOCAL_HOST_URL, async () => {
		refreshed = true;
	});

	expect(refreshed).toBe(false);
	expect(headers.Authorization).toBe("Bearer secret");
});

test("a relay call with a usable token does not wait on a refresh", async () => {
	setJwt("usable");
	let refreshed = false;

	const headers = await resolveHostServiceHeaders(
		RELAY_HOST_URL,
		async () => {
			refreshed = true;
		},
		() => false,
	);

	expect(refreshed).toBe(false);
	expect(headers.Authorization).toBe("Bearer usable");
});

test("a relay call tells the remote host that usage data is off", () => {
	setJwt("token");
	setHostServiceSecret(LOCAL_HOST_URL, "secret");
	setTelemetryEnabled(false);

	expect(getHostServiceHeaders(RELAY_HOST_URL)[TELEMETRY_HEADER]).toBe("off");
	expect(
		getHostServiceHeaders(LOCAL_HOST_URL)[TELEMETRY_HEADER],
	).toBeUndefined();
});

test("a workspace still being created holds its requests until its token is set, fails them with the create, and leaves other hosts alone", async () => {
	setJwt("user");
	const noRefresh = [async () => {}, () => false] as const;
	const created = new Promise<void>(() => {});
	const failed = Promise.withResolvers<void>();
	holdForHostServiceSecret(CREATING_URL, created);
	holdForHostServiceSecret(FAILING_URL, failed.promise);
	const held = resolveHostServiceHeaders(CREATING_URL, ...noRefresh);
	const doomed = resolveHostServiceHeaders(FAILING_URL, ...noRefresh);

	expect(getHostServiceWsToken(CREATING_URL)).toBeNull();
	expect(
		(await resolveHostServiceHeaders(RELAY_HOST_URL, ...noRefresh))
			.Authorization,
	).toBe("Bearer user");

	setHostServiceSecret(CREATING_URL, "ticket");
	expect((await held).Authorization).toBe("Bearer ticket");
	failed.reject(new Error("create failed"));
	await expect(doomed).rejects.toThrow("create failed");
	expect(hasOrAwaitsHostServiceSecret(FAILING_URL)).toBe(false);
});

test("an opened workspace keeps a hold already in place, its socket waits for the ticket, and the hold is gone once access settles", async () => {
	setJwt("user");
	const created = Promise.withResolvers<void>();
	holdForHostServiceSecret(OPENED_URL, created.promise);
	let addressed = false;
	awaitHostServiceSecret(OPENED_URL, async () => {
		addressed = true;
	});
	expect(addressed).toBe(false);

	const token = resolveHostServiceWsToken(OPENED_URL);
	setHostServiceSecret(OPENED_URL, "ticket");
	expect(await token).toBe("ticket");
	created.resolve();
	await created.promise;
	await Promise.resolve();

	removeHostServiceSecret(OPENED_URL);
	expect(hasOrAwaitsHostServiceSecret(OPENED_URL)).toBe(false);
	const refused = Promise.withResolvers<void>();
	awaitHostServiceSecret(OPENED_URL, () => refused.promise);
	expect(hasOrAwaitsHostServiceSecret(OPENED_URL)).toBe(true);
	refused.reject(new Error("access refused"));
	await expect(resolveHostServiceHeaders(OPENED_URL)).rejects.toThrow(
		"access refused",
	);
	expect(hasOrAwaitsHostServiceSecret(OPENED_URL)).toBe(false);
});

test("after a refused access the workspace's requests and socket carry no bearer, not the user's token", async () => {
	setJwt("user");
	const refused = Promise.withResolvers<void>();
	holdForHostServiceSecret(FAILING_URL, refused.promise);
	refused.reject(new Error("access refused"));
	await refused.promise.catch(() => {});
	await Promise.resolve();

	expect(hasOrAwaitsHostServiceSecret(FAILING_URL)).toBe(false);
	expect(getHostServiceHeaders(FAILING_URL).Authorization).toBeUndefined();
	expect(await resolveHostServiceWsToken(FAILING_URL)).toBeNull();
});

test("a token that arrives for a session that is gone is not sent, and sign-out leaves none", () => {
	setJwt("account-b");
	rememberJwt("account-a-session", "account-a");
	expect(getHostServiceWsToken(RELAY_HOST_URL)).toBe("account-b");

	setAuthToken(null);
	rememberJwt("session", "account-b-late");
	expect(getHostServiceWsToken(RELAY_HOST_URL)).toBeNull();
	expect(getHostServiceHeaders(RELAY_HOST_URL).Authorization).toBeUndefined();
});
