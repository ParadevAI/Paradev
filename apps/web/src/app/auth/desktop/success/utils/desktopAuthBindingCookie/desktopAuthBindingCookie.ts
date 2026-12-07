import { env as authEnv } from "@superset/auth/env";
import {
	DESKTOP_AUTH_BINDING_COOKIE_PATH,
	type DesktopAuthBinding,
	desktopAuthBindingCookieName,
	verifyDesktopAuthBinding,
} from "@superset/shared/desktop-auth-binding";
import { cookies } from "next/headers";
import { env } from "@/env";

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

export async function consumeDesktopAuthBinding(
	binding: DesktopAuthBinding,
): Promise<boolean> {
	const valid = await hasDesktopAuthBinding(binding);
	(await cookies()).delete({
		name: desktopAuthBindingCookieName(binding.state),
		path: DESKTOP_AUTH_BINDING_COOKIE_PATH,
		domain: authEnv.NEXT_PUBLIC_COOKIE_DOMAIN,
	});
	return valid;
}
