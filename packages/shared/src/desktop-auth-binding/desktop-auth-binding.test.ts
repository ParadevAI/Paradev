import { expect, test } from "bun:test";
import {
	DESKTOP_AUTH_BINDING_TTL_SECONDS,
	type DesktopAuthBinding,
	desktopAuthBindingCookieName,
	desktopAuthBindingSetCookie,
	signDesktopAuthBinding,
	verifyDesktopAuthBinding,
} from "./desktop-auth-binding";

const secret = "test-secret";
const now = 1_700_000_000_000;
const binding: DesktopAuthBinding = {
	state: "state-a",
	protocol: "superset",
	localCallback: "http://127.0.0.1:51741/auth/callback",
};

test("accepts the binding it signed until it expires", () => {
	const value = signDesktopAuthBinding(binding, { secret, now });
	expect(verifyDesktopAuthBinding(value, binding, { secret, now })).toBe(true);
	const ttl = DESKTOP_AUTH_BINDING_TTL_SECONDS * 1000;
	expect(
		verifyDesktopAuthBinding(value, binding, { secret, now: now + ttl - 1 }),
	).toBe(true);
	expect(
		verifyDesktopAuthBinding(value, binding, { secret, now: now + ttl }),
	).toBe(false);
});

test("rejects a different state, protocol or loopback port", () => {
	const value = signDesktopAuthBinding(binding, { secret, now });
	for (const other of [
		{ ...binding, state: "state-b" },
		{ ...binding, protocol: "superset-dev" },
		{ ...binding, localCallback: "http://127.0.0.1:4444/auth/callback" },
		{ ...binding, localCallback: "http://localhost:51741/auth/callback" },
		{ ...binding, localCallback: "http://127.0.0.1:51741/auth/other" },
		{ ...binding, localCallback: null },
	]) {
		expect(verifyDesktopAuthBinding(value, other, { secret, now })).toBe(false);
	}
});

test("rejects a missing, tampered or foreign-key value", () => {
	const value = signDesktopAuthBinding(binding, { secret, now });
	const [encoded, signature] = value.split(".");
	const forged = Buffer.from(
		JSON.stringify({ s: "state-a", p: "superset", c: null, e: now + 1e6 }),
	).toString("base64url");
	for (const candidate of [
		undefined,
		"",
		encoded,
		`${forged}.${signature}`,
		`${value}.extra`,
		signDesktopAuthBinding(binding, { secret: "other", now }),
	]) {
		expect(verifyDesktopAuthBinding(candidate, binding, { secret, now })).toBe(
			false,
		);
	}
});

test("cookie is per state, httpOnly, Lax and short-lived", () => {
	expect(desktopAuthBindingCookieName("a")).not.toBe(
		desktopAuthBindingCookieName("b"),
	);
	const header = desktopAuthBindingSetCookie(binding, {
		secret,
		now,
		domain: ".paradev.com",
		secure: true,
	});
	expect(header.startsWith(`${desktopAuthBindingCookieName("state-a")}=`)).toBe(
		true,
	);
	expect(header).toContain("; Path=/auth/desktop");
	expect(header).toContain(`; Max-Age=${DESKTOP_AUTH_BINDING_TTL_SECONDS}`);
	expect(header).toContain("; HttpOnly; SameSite=Lax");
	expect(header).toContain("; Domain=.paradev.com; Secure");
	expect(
		desktopAuthBindingSetCookie(binding, { secret, now, secure: false }),
	).not.toMatch(/Domain|Secure/);
});
