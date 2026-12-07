import {
	DEFAULT_DESKTOP_PROTOCOL,
	type DesktopAuthBinding,
} from "@superset/shared/desktop-auth-binding";
import {
	isDesktopProtocol,
	parseLoopbackCallback,
} from "../desktopCallbackTarget";

export interface DesktopSignInParams {
	state?: string;
	protocol?: string;
	localCallback?: string;
}

export interface DesktopSignInRequest {
	binding: DesktopAuthBinding;
	localCallbackUrl?: URL;
}

export function parseDesktopSignInRequest({
	state,
	protocol = DEFAULT_DESKTOP_PROTOCOL,
	localCallback,
}: DesktopSignInParams): DesktopSignInRequest | undefined {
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
