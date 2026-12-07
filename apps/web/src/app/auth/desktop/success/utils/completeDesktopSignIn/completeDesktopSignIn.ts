import type { DesktopAuthBinding } from "@superset/shared/desktop-auth-binding";
import {
	type DesktopSignInParams,
	parseDesktopSignInRequest,
} from "../desktopSignInRequest";

const DESKTOP_SESSION_TTL_MS = 60 * 60 * 24 * 30 * 1000;

export interface DesktopHandOff {
	url: string;
	localCallbackUrl?: string;
}

export interface DesktopSignInSession {
	userId: string;
	activeOrganizationId?: string | null;
}

export interface CompleteDesktopSignInDeps {
	getSession: () => Promise<DesktopSignInSession | null>;
	hasBinding: (binding: DesktopAuthBinding) => Promise<boolean>;
	claim: (
		binding: DesktopAuthBinding,
	) => Promise<{ release: () => Promise<void> } | null>;
	createSession: (input: {
		token: string;
		userId: string;
		expiresAt: Date;
		activeOrganizationId?: string | null;
	}) => Promise<void>;
	clearBinding: (binding: DesktopAuthBinding) => Promise<void>;
	createToken: () => string;
	now: () => number;
}

export async function completeDesktopSignIn(
	params: DesktopSignInParams,
	expectedUserId: string,
	deps: CompleteDesktopSignInDeps,
): Promise<DesktopHandOff | null> {
	const request = parseDesktopSignInRequest(params);
	if (!request) return null;

	const session = await deps.getSession();
	if (!session || session.userId !== expectedUserId) return null;
	if (!(await deps.hasBinding(request.binding))) return null;

	const claim = await deps.claim(request.binding);
	if (!claim) return null;

	const token = deps.createToken();
	const expiresAt = new Date(deps.now() + DESKTOP_SESSION_TTL_MS);
	try {
		await deps.createSession({
			token,
			userId: session.userId,
			expiresAt,
			activeOrganizationId: session.activeOrganizationId,
		});
	} catch (error) {
		console.error("Failed to create desktop session:", error);
		await claim.release().catch((releaseError) => {
			console.error("Failed to release desktop sign-in claim:", releaseError);
		});
		throw error;
	}
	await deps.clearBinding(request.binding).catch((clearError) => {
		console.error("Failed to clear desktop auth binding:", clearError);
	});

	const { state, protocol } = request.binding;
	const handOff = new URLSearchParams({
		token,
		expiresAt: expiresAt.toISOString(),
		state,
	});
	const url = `${protocol}://auth/callback?${handOff}`;
	const localCallbackUrl = request.localCallbackUrl;
	if (!localCallbackUrl) return { url };
	localCallbackUrl.search = handOff.toString();
	return { url, localCallbackUrl: localCallbackUrl.toString() };
}
