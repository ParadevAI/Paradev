import { describe, expect, test } from "bun:test";
import {
	decideAppPermission,
	decideSitePermission,
	originOf,
	type PageAnswer,
	type PermissionAsk,
	promptKey,
	type SiteGrants,
} from "./decide-site-permission";

const SITE = "https://meet.example.com";
const EMBED = "https://widget.example.net";

function decide(
	ask: Partial<PermissionAsk>,
	storedGrants?: SiteGrants,
	pageAnswers: Record<string, PageAnswer> = {},
	onScreen = true,
) {
	return decideSitePermission({
		onScreen,
		ask: {
			permission: "media",
			mediaTypes: ["audio"],
			topOrigin: SITE,
			frameOrigin: SITE,
			...ask,
		},
		storedGrants,
		pageAnswers: new Map(Object.entries(pageAnswers)),
	});
}

describe("decideSitePermission", () => {
	test("asks before a site gets the microphone", () => {
		expect(decide({})).toEqual({
			kind: "prompt",
			subject: {
				kind: "site",
				permission: "microphone",
				topOrigin: SITE,
				frameOrigin: SITE,
				rememberable: true,
			},
		});
	});

	test("a remembered choice answers without a prompt", () => {
		expect(decide({}, { microphone: "allow" })).toEqual({ kind: "allow" });
		expect(decide({}, { microphone: "block" })).toEqual({ kind: "deny" });
	});

	test("a grant for one permission does not cover another", () => {
		expect(
			decide(
				{ permission: "geolocation", mediaTypes: [] },
				{
					microphone: "allow",
				},
			).kind,
		).toBe("prompt");
	});

	test("clipboard reading and notifications ask, then follow the remembered choice", () => {
		for (const permission of ["clipboard-read", "notifications"] as const) {
			const ask = { permission, mediaTypes: [] };
			expect(decide(ask)).toEqual({
				kind: "prompt",
				subject: {
					kind: "site",
					permission,
					topOrigin: SITE,
					frameOrigin: SITE,
					rememberable: true,
				},
			});
			expect(decide(ask, { [permission]: "allow" }).kind).toBe("allow");
			expect(decide(ask, { [permission]: "block" }).kind).toBe("deny");
		}
	});

	test("a pane the user cannot see gets only the silent permissions", () => {
		expect(decide({}, { microphone: "allow" }, {}, false).kind).toBe("deny");
		expect(decide({}, undefined, {}, false).kind).toBe("deny");
		expect(
			decide({ permission: "fullscreen" }, undefined, {}, false).kind,
		).toBe("allow");
	});

	test("camera and permissions outside the prompt list are denied", () => {
		expect(decide({ mediaTypes: ["video"] }).kind).toBe("deny");
		expect(decide({ mediaTypes: ["audio", "video"] }).kind).toBe("deny");
		expect(decide({ mediaTypes: [] }).kind).toBe("deny");
		expect(decide({ permission: "midi" }).kind).toBe("deny");
		expect(decide({ permission: "not-a-permission" }).kind).toBe("deny");
	});

	test("what Chrome grants silently stays granted", () => {
		expect(decide({ permission: "fullscreen" }).kind).toBe("allow");
		expect(decide({ permission: "clipboard-sanitized-write" }).kind).toBe(
			"allow",
		);
	});

	test("opaque origins are denied", () => {
		expect(decide({ topOrigin: null }).kind).toBe("deny");
		expect(decide({ frameOrigin: null }).kind).toBe("deny");
	});

	test("a cross-origin frame never inherits the tab's remembered grant", () => {
		expect(decide({ frameOrigin: EMBED }, { microphone: "allow" })).toEqual({
			kind: "prompt",
			subject: {
				kind: "site",
				permission: "microphone",
				topOrigin: SITE,
				frameOrigin: EMBED,
				rememberable: false,
			},
		});
		expect(decide({ frameOrigin: EMBED }, { microphone: "block" }).kind).toBe(
			"deny",
		);
	});

	test("an answer for this page covers only that frame and permission", () => {
		const embedded = promptKey({
			kind: "site",
			permission: "microphone",
			topOrigin: SITE,
			frameOrigin: EMBED,
			rememberable: false,
		});
		const allowed = { [embedded]: "allow" as const };
		expect(decide({ frameOrigin: EMBED }, undefined, allowed).kind).toBe(
			"allow",
		);
		expect(decide({}, undefined, allowed).kind).toBe("prompt");
		expect(
			decide({ frameOrigin: EMBED }, undefined, { [embedded]: "deny" }).kind,
		).toBe("deny");
	});

	test("opening another app asks every time until the page is refused", () => {
		const ask = { permission: "openExternal", mediaTypes: [] };
		const key = promptKey({ kind: "openExternal", topOrigin: SITE });
		expect(decide(ask).kind).toBe("prompt");
		expect(decide(ask, undefined, { [key]: "allow" }).kind).toBe("prompt");
		expect(decide(ask, undefined, { [key]: "deny" }).kind).toBe("deny");
	});
});

describe("decideAppPermission", () => {
	const app = (permission: string, mediaTypes: string[] = []) =>
		decideAppPermission({ permission, mediaTypes, isAppDocument: true });

	test("the app document gets the mic for dictation and the clipboard", () => {
		expect(app("media", ["audio"])).toBe(true);
		expect(app("clipboard-read")).toBe(true);
		expect(app("clipboard-sanitized-write")).toBe(true);
		expect(app("local-fonts")).toBe(true);
		expect(app("fullscreen")).toBe(true);
	});

	test("the app document gets nothing else", () => {
		expect(app("media", ["video"])).toBe(false);
		expect(app("geolocation")).toBe(false);
		expect(app("pointerLock")).toBe(false);
		expect(app("screen-wake-lock")).toBe(false);
		expect(app("notifications")).toBe(false);
	});

	test("frames and guests in the app session get nothing", () => {
		expect(
			decideAppPermission({
				permission: "clipboard-read",
				mediaTypes: [],
				isAppDocument: false,
			}),
		).toBe(false);
	});
});

describe("originOf", () => {
	test("keeps web origins and drops opaque ones", () => {
		expect(originOf("https://meet.example.com/room?x=1")).toBe(SITE);
		expect(originOf("data:text/html,hi")).toBeNull();
		expect(originOf("file:///tmp/a.html")).toBeNull();
		expect(originOf("")).toBeNull();
	});
});
