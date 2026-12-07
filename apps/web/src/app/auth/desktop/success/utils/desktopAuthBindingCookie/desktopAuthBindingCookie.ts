import { env as authEnv } from "@superset/auth/env";
import {
	DESKTOP_AUTH_BINDING_COOKIE_PATH,
	DESKTOP_AUTH_BINDING_TTL_SECONDS,
	type DesktopAuthBinding,
	desktopAuthBindingCookieName,
	verifyDesktopAuthBinding,
} from "@superset/shared/desktop-auth-binding";
import { Redis } from "@upstash/redis";
import { cookies } from "next/headers";
import { env } from "@/env";

const redis =
	env.KV_REST_API_URL && env.KV_REST_API_TOKEN
		? new Redis({ url: env.KV_REST_API_URL, token: env.KV_REST_API_TOKEN })
		: null;

export async function hasDesktopAuthBinding(
	binding: DesktopAuthBinding,
): Promise<boolean> {
	const value = (await cookies()).get(
		desktopAuthBindingCookieName(binding.state),
	)?.value;
	return verifyDesktopAuthBinding(value, binding, {
		secret: env.BETTER_AUTH_SECRET,
		now: Date.now(),
	});
}

export interface DesktopAuthBindingClaim {
	release: () => Promise<void>;
}

export async function claimDesktopAuthBinding(
	binding: DesktopAuthBinding,
): Promise<DesktopAuthBindingClaim | null> {
	if (!redis) return { release: async () => {} };
	const key = `desktop-auth-binding:${desktopAuthBindingCookieName(binding.state)}`;
	const claimed = await redis.set(key, 1, {
		nx: true,
		ex: DESKTOP_AUTH_BINDING_TTL_SECONDS,
	});
	if (claimed !== "OK") return null;
	return {
		release: async () => {
			await redis.del(key);
		},
	};
}

export async function clearDesktopAuthBinding(
	binding: DesktopAuthBinding,
): Promise<void> {
	(await cookies()).delete({
		name: desktopAuthBindingCookieName(binding.state),
		path: DESKTOP_AUTH_BINDING_COOKIE_PATH,
		domain: authEnv.NEXT_PUBLIC_COOKIE_DOMAIN,
	});
}
