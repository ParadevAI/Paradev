type RequestHandler = NonNullable<
	Parameters<Electron.Session["setPermissionRequestHandler"]>[0]
>;
export type ElectronPermission = Parameters<RequestHandler>[1];

export const SITE_PERMISSIONS = [
	"microphone",
	"clipboard-read",
	"geolocation",
	"notifications",
] as const;
export type SitePermission = (typeof SITE_PERMISSIONS)[number];
export type SiteGrant = "allow" | "block";
export type SiteGrants = Partial<Record<SitePermission, SiteGrant>>;

type PermissionPolicy =
	| "allow"
	| "deny"
	| "media"
	| "openExternal"
	| SitePermission;

/** Chrome grants the `allow` rows without a prompt. */
export const PANE_PERMISSION_POLICY = {
	ar: "deny",
	"automatic-fullscreen": "deny",
	"background-fetch": "deny",
	"background-sync": "deny",
	"captured-surface-control": "deny",
	"clipboard-read": "clipboard-read",
	"clipboard-sanitized-write": "allow",
	"deprecated-sync-clipboard-read": "deny",
	"display-capture": "deny",
	fileSystem: "deny",
	fullscreen: "allow",
	geolocation: "geolocation",
	"geolocation-approximate": "geolocation",
	"hand-tracking": "deny",
	hid: "deny",
	"idle-detection": "deny",
	keyboardLock: "deny",
	"local-fonts": "deny",
	"local-network": "allow",
	"local-network-access": "allow",
	"loopback-network": "allow",
	media: "media",
	mediaKeySystem: "deny",
	midi: "deny",
	midiSysex: "deny",
	nfc: "deny",
	notifications: "notifications",
	openExternal: "openExternal",
	"payment-handler": "deny",
	"periodic-background-sync": "deny",
	"persistent-storage": "deny",
	pointerLock: "allow",
	"screen-wake-lock": "allow",
	sensors: "deny",
	serial: "deny",
	"smart-card": "deny",
	"speaker-selection": "deny",
	"storage-access": "deny",
	"system-wake-lock": "deny",
	"top-level-storage-access": "deny",
	usb: "deny",
	vr: "deny",
	"web-app-installation": "deny",
	"web-printing": "deny",
	"window-management": "deny",
	unknown: "deny",
} as const satisfies Record<ElectronPermission, PermissionPolicy>;

export interface PermissionAsk {
	permission: string;
	/** `audio` and `video` for a `media` request; empty otherwise. */
	mediaTypes: readonly string[];
	/** Origin of the page in the tab; null when it is opaque. */
	topOrigin: string | null;
	/** Origin of the frame that asked; null when it is opaque. */
	frameOrigin: string | null;
}

export type PromptSubject =
	| {
			kind: "site";
			permission: SitePermission;
			topOrigin: string;
			frameOrigin: string;
			rememberable: boolean;
	  }
	| { kind: "openExternal"; topOrigin: string };

export type PermissionDecision =
	| { kind: "allow" }
	| { kind: "deny" }
	| { kind: "prompt"; subject: PromptSubject };

const ALLOW: PermissionDecision = { kind: "allow" };
const DENY: PermissionDecision = { kind: "deny" };

function policyOf(ask: PermissionAsk): PermissionPolicy {
	const policy: PermissionPolicy | undefined =
		PANE_PERMISSION_POLICY[ask.permission as ElectronPermission];
	if (policy !== "media") return policy ?? "deny";
	const onlyAudio =
		ask.mediaTypes.length > 0 &&
		ask.mediaTypes.every((type) => type === "audio");
	return onlyAudio ? "microphone" : "deny";
}

export type PageAnswer = "allow" | "deny";

export function promptKey(subject: PromptSubject): string {
	return subject.kind === "openExternal"
		? `openExternal ${subject.topOrigin}`
		: `${subject.permission} ${subject.topOrigin} ${subject.frameOrigin}`;
}

/**
 * Remembered grants belong to the tab's origin. A frame of another origin
 * never inherits them: it can only be allowed for the page it is on.
 */
export function decideSitePermission({
	ask,
	onScreen,
	storedGrants,
	pageAnswers,
}: {
	ask: PermissionAsk;
	/** A pane the user cannot see gets only the permissions Chrome grants silently. */
	onScreen: boolean;
	storedGrants: SiteGrants | undefined;
	/** Answers given on the page that is open now, by `promptKey`. */
	pageAnswers: ReadonlyMap<string, PageAnswer>;
}): PermissionDecision {
	const policy = policyOf(ask);
	if (policy === "allow") return ALLOW;
	if (policy === "deny" || policy === "media" || !onScreen) return DENY;
	const { topOrigin, frameOrigin } = ask;
	if (!topOrigin || !frameOrigin) return DENY;
	if (policy === "openExternal") {
		const subject: PromptSubject = { kind: "openExternal", topOrigin };
		return pageAnswers.get(promptKey(subject)) === "deny"
			? DENY
			: { kind: "prompt", subject };
	}
	const stored = storedGrants?.[policy];
	if (stored === "block") return DENY;
	const sameOrigin = topOrigin === frameOrigin;
	const subject: PromptSubject = {
		kind: "site",
		permission: policy,
		topOrigin,
		frameOrigin,
		rememberable: sameOrigin,
	};
	const pageAnswer = pageAnswers.get(promptKey(subject));
	if (pageAnswer) return pageAnswer === "allow" ? ALLOW : DENY;
	if (sameOrigin && stored === "allow") return ALLOW;
	return { kind: "prompt", subject };
}

const APP_DOCUMENT_PERMISSIONS = new Set<ElectronPermission>([
	"clipboard-read",
	"clipboard-sanitized-write",
	"fullscreen",
	"local-fonts",
	"local-network",
	"local-network-access",
	"loopback-network",
]);

/** The app's own document gets what its UI uses, and nothing else. */
export function decideAppPermission({
	permission,
	mediaTypes,
	isAppDocument,
}: {
	permission: string;
	mediaTypes: readonly string[];
	isAppDocument: boolean;
}): boolean {
	if (!isAppDocument) return false;
	if (permission === "media") {
		return (
			mediaTypes.length > 0 && mediaTypes.every((type) => type === "audio")
		);
	}
	return APP_DOCUMENT_PERMISSIONS.has(permission as ElectronPermission);
}

/** `null` for opaque origins (`data:`, `file:`, sandboxed frames). */
export function originOf(url: string | undefined | null): string | null {
	if (!url) return null;
	try {
		const origin = new URL(url).origin;
		return origin === "null" ? null : origin;
	} catch {
		return null;
	}
}
