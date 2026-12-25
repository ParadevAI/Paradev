import { describe, expect, test } from "bun:test";
import { ATTACHMENT_PARTS_MIN_HOST_VERSION } from "./attachment-limits";
import {
	CHAT_LAUNCH_EFFORT_MIN_HOST_VERSION,
	CHAT_SELECTIONS_MIN_HOST_VERSION,
	deriveHostVersionState,
	hostLaunchesChatWithEffort,
	hostNeedsUpdate,
	hostReadsAttachmentParts,
	hostRemembersChatSelections,
	isHostUpdateTarget,
	parseHostInstallSource,
	preCapabilitiesHostSupportsChat,
} from "./host-version";

describe("deriveHostVersionState", () => {
	test("same version is current", () => {
		expect(deriveHostVersionState("1.27.0", "1.27.0")).toBe("current");
	});

	test("older than the client but above the floor is behind", () => {
		expect(deriveHostVersionState("1.22.0", "1.27.0", "1.21.0")).toBe("behind");
	});

	test("below the floor is incompatible even when the client is older too", () => {
		expect(deriveHostVersionState("1.19.3", "1.27.0", "1.21.0")).toBe(
			"incompatible",
		);
		expect(deriveHostVersionState("1.19.3", "1.19.3", "1.21.0")).toBe(
			"incompatible",
		);
	});

	test("exactly the floor is not incompatible", () => {
		expect(deriveHostVersionState("1.21.0", "1.27.0", "1.21.0")).toBe("behind");
	});

	test("newer than the client is ahead", () => {
		expect(deriveHostVersionState("1.28.0", "1.27.0")).toBe("ahead");
	});

	test("canary suffixes still compare on the base version", () => {
		expect(deriveHostVersionState("1.27.0", "1.27.0-canary.20260907")).toBe(
			"current",
		);
	});

	test("missing or unparseable versions are unknown, never behind", () => {
		expect(deriveHostVersionState(null, "1.27.0")).toBe("unknown");
		expect(deriveHostVersionState("", "1.27.0")).toBe("unknown");
		expect(deriveHostVersionState("garbage", "1.27.0")).toBe("unknown");
		expect(deriveHostVersionState("1.27.0", null)).toBe("unknown");
	});

	test("a host below the floor is incompatible even with an unknown client", () => {
		expect(deriveHostVersionState("1.0.0", undefined, "1.21.0")).toBe(
			"incompatible",
		);
	});
});

describe("hostNeedsUpdate", () => {
	test("only behind and incompatible want an update", () => {
		expect(hostNeedsUpdate("behind")).toBe(true);
		expect(hostNeedsUpdate("incompatible")).toBe(true);
		expect(hostNeedsUpdate("current")).toBe(false);
		expect(hostNeedsUpdate("ahead")).toBe(false);
		expect(hostNeedsUpdate("unknown")).toBe(false);
	});
});

describe("parseHostInstallSource", () => {
	test("accepts the known sources and falls back to unknown", () => {
		expect(parseHostInstallSource("desktop")).toBe("desktop");
		expect(parseHostInstallSource("cli")).toBe("cli");
		expect(parseHostInstallSource("dev")).toBe("dev");
		expect(parseHostInstallSource(undefined)).toBe("unknown");
		expect(parseHostInstallSource("systemd")).toBe("unknown");
	});
});

test("development versions do not block workspaces", () => {
	expect(deriveHostVersionState("0.0.0-dev", "1.27.0")).toBe("unknown");
});

test("only released app versions can target a standalone update", () => {
	expect(isHostUpdateTarget("1.27.0")).toBe(true);
	for (const version of ["1.27.0-canary.1", "0.0.0-dev", "v1.27.0", "01.27.0"])
		expect(isHostUpdateTarget(version)).toBe(false);
});

describe("hostReadsAttachmentParts", () => {
	test("a host at or above the floor reads parts; an older or unknown one gets path tags", () => {
		expect(hostReadsAttachmentParts(ATTACHMENT_PARTS_MIN_HOST_VERSION)).toBe(
			true,
		);
		expect(hostReadsAttachmentParts("9.0.0")).toBe(true);
		expect(hostReadsAttachmentParts("1.40.0")).toBe(false);
		expect(hostReadsAttachmentParts(undefined)).toBe(false);
	});
});

describe("hostRemembersChatSelections", () => {
	test("a host at or above the floor keeps chat picks; an older or unknown one does not", () => {
		expect(hostRemembersChatSelections(CHAT_SELECTIONS_MIN_HOST_VERSION)).toBe(
			true,
		);
		expect(hostRemembersChatSelections("2.0.5")).toBe(false);
		expect(hostRemembersChatSelections(undefined)).toBe(false);
	});
});

describe("hostLaunchesChatWithEffort", () => {
	test("a host at or above the floor starts a chat on its effort; an older or unknown one does not", () => {
		expect(
			hostLaunchesChatWithEffort(CHAT_LAUNCH_EFFORT_MIN_HOST_VERSION),
		).toBe(true);
		expect(hostLaunchesChatWithEffort("2.0.8")).toBe(false);
		expect(hostLaunchesChatWithEffort(null)).toBe(false);
	});
});

describe("preCapabilitiesHostSupportsChat", () => {
	test("rejects harnesses newer than sessions.capabilities regardless of host version", () => {
		expect(preCapabilitiesHostSupportsChat("fx", undefined)).toBe(false);
		expect(preCapabilitiesHostSupportsChat("fx", "1.39.0")).toBe(false);
		expect(preCapabilitiesHostSupportsChat("fx", "0.0.0-dev")).toBe(false);
		expect(preCapabilitiesHostSupportsChat("agy", "1.39.0")).toBe(false);
	});

	test("gates pre-capabilities harnesses by the release that introduced them", () => {
		expect(preCapabilitiesHostSupportsChat("claude", "1.33.0")).toBe(false);
		expect(preCapabilitiesHostSupportsChat("claude", "1.34.0")).toBe(true);
		expect(preCapabilitiesHostSupportsChat("codex", "1.33.9")).toBe(false);
		expect(preCapabilitiesHostSupportsChat("codex", "1.34.0")).toBe(true);
		expect(preCapabilitiesHostSupportsChat("pdev", "1.38.0")).toBe(false);
		expect(preCapabilitiesHostSupportsChat("pdev", "1.39.0")).toBe(true);
	});

	test("treats missing, unparseable, or dev versions as unknown for pre-capabilities harnesses", () => {
		expect(preCapabilitiesHostSupportsChat("claude", null)).toBe(true);
		expect(preCapabilitiesHostSupportsChat("claude", undefined)).toBe(true);
		expect(preCapabilitiesHostSupportsChat("claude", "0.0.0-dev")).toBe(true);
		expect(preCapabilitiesHostSupportsChat("claude", "garbage")).toBe(true);
	});
});
