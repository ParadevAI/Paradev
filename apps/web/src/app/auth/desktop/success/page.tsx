import { msg } from "@lingui/core/macro";
import { auth } from "@superset/auth/server";
import { BRAND } from "@superset/shared/brand";
import { headers } from "next/headers";
import { initServerI18n } from "@/lib/i18n-server";
import { finishDesktopSignIn } from "./actions/finishDesktopSignIn";
import { DesktopAuthCard } from "./components/DesktopAuthCard";
import { DesktopRedirect } from "./components/DesktopRedirect";
import { hasDesktopAuthBinding } from "./utils/desktopAuthBindingCookie";
import { parseDesktopSignInRequest } from "./utils/desktopSignInRequest";

export default async function DesktopSuccessPage({
	searchParams,
}: {
	searchParams: Promise<{
		desktop_state?: string | string[];
		desktop_protocol?: string | string[];
		desktop_local_callback?: string | string[];
	}>;
}) {
	const i18n = await initServerI18n();
	const appName = BRAND.NAME;
	const signInFailed = (
		<DesktopAuthCard
			title={i18n._(msg({ message: "Sign-in didn't finish" }))}
			description={i18n._(
				msg({ message: `Go back to ${appName} and sign in again.` }),
			)}
		/>
	);

	const {
		desktop_state: state,
		desktop_protocol: protocol,
		desktop_local_callback: localCallback,
	} = await searchParams;
	const params = { state, protocol, localCallback };
	const request = parseDesktopSignInRequest(params);
	if (!request) {
		return signInFailed;
	}

	let session: Awaited<ReturnType<typeof auth.api.getSession>> | null = null;
	try {
		session = await auth.api.getSession({ headers: await headers() });
	} catch (error) {
		console.error("Failed to get session for desktop auth:", error);
		return signInFailed;
	}

	if (!session || !(await hasDesktopAuthBinding(request.binding))) {
		return signInFailed;
	}

	return (
		<DesktopRedirect
			email={session.user.email}
			finish={finishDesktopSignIn.bind(null, params, session.user.id)}
		/>
	);
}
