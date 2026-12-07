import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { PROTOCOL_SCHEMES } from "../constants";

export const DEFAULT_DESKTOP_PROTOCOL = PROTOCOL_SCHEMES.PROD;
export const DESKTOP_AUTH_BINDING_TTL_SECONDS = 10 * 60;
export const DESKTOP_AUTH_BINDING_COOKIE_PATH = "/auth/desktop";

export interface DesktopAuthBinding {
	state: string;
	protocol: string;
	localCallback: string | null;
}

interface SigningOptions {
	secret: string;
	now: number;
}

interface SignedPayload {
	s: string;
	p: string;
	c: string | null;
	e: number;
}

export function desktopAuthBindingCookieName(state: string): string {
	const digest = createHash("sha256").update(state).digest("hex");
	return `desktop_auth_${digest.slice(0, 24)}`;
}

function sign(payload: string, secret: string): string {
	return createHmac("sha256", secret)
		.update(`desktop-auth-binding:${payload}`)
		.digest("base64url");
}

export function signDesktopAuthBinding(
	binding: DesktopAuthBinding,
	{ secret, now }: SigningOptions,
): string {
	const payload: SignedPayload = {
		s: binding.state,
		p: binding.protocol,
		c: binding.localCallback,
		e: now + DESKTOP_AUTH_BINDING_TTL_SECONDS * 1000,
	};
	const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
	return `${encoded}.${sign(encoded, secret)}`;
}

function readPayload(value: string, secret: string): SignedPayload | undefined {
	const [encoded, signature, ...rest] = value.split(".");
	if (!encoded || !signature || rest.length > 0) return undefined;
	const expected = Buffer.from(sign(encoded, secret));
	const actual = Buffer.from(signature);
	if (expected.length !== actual.length) return undefined;
	if (!timingSafeEqual(expected, actual)) return undefined;
	try {
		return JSON.parse(
			Buffer.from(encoded, "base64url").toString("utf8"),
		) as SignedPayload;
	} catch {
		return undefined;
	}
}

export function verifyDesktopAuthBinding(
	value: string | undefined,
	expected: DesktopAuthBinding,
	{ secret, now }: SigningOptions,
): boolean {
	if (!value) return false;
	const payload = readPayload(value, secret);
	if (!payload) return false;
	return (
		typeof payload.e === "number" &&
		payload.e > now &&
		payload.s === expected.state &&
		payload.p === expected.protocol &&
		payload.c === expected.localCallback
	);
}

export function desktopAuthBindingSetCookie(
	binding: DesktopAuthBinding,
	options: SigningOptions & { domain?: string; secure: boolean },
): string {
	const parts = [
		`${desktopAuthBindingCookieName(binding.state)}=${signDesktopAuthBinding(binding, options)}`,
		`Path=${DESKTOP_AUTH_BINDING_COOKIE_PATH}`,
		`Max-Age=${DESKTOP_AUTH_BINDING_TTL_SECONDS}`,
		"HttpOnly",
		"SameSite=Lax",
	];
	if (options.domain) parts.push(`Domain=${options.domain}`);
	if (options.secure) parts.push("Secure");
	return parts.join("; ");
}
