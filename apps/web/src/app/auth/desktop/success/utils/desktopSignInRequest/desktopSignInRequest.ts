import {
	DEFAULT_DESKTOP_PROTOCOL,
	type DesktopAuthBinding,
} from "@superset/shared/desktop-auth-binding";
import {
	isDesktopProtocol,
	parseLoopbackCallback,
} from "../desktopCallbackTarget";

export interface DesktopSignInParams {
	state?: string | string[];
	protocol?: string | string[];
	localCallback?: string | string[];
}

export interface DesktopSignInRequest {
	binding: DesktopAuthBinding;
	localCallbackUrl?: URL;
}

export function parseDesktopSignInRequest(
	params: DesktopSignInParams,
): DesktopSignInRequest | undefined {
	const { state, localCallback } = params;
	const protocol = params.protocol || DEFAULT_DESKTOP_PROTOCOL;
	if (
		typeof state !== "string" ||
		typeof protocol !== "string" ||
		(localCallback !== undefined && typeof localCallback !== "string")
	)
		return undefined;
	if (!state || !isDesktopProtocol(protocol)) return undefined;
	const localCallbackUrl = localCallback
		? parseLoopbackCallback(localCallback)
		: undefined;
	if (localCallback && !localCallbackUrl) return undefined;
	return {
		binding: { state, protocol, localCallback: localCallback ?? null },
		localCallbackUrl,
	};
}
