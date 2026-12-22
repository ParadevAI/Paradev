import { beforeEach, describe, expect, mock, test } from "bun:test";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { GATED_FEATURES } from "renderer/components/Paywall/constants";

const router = await import("@tanstack/react-router");
let paid = true;
let isReady = true;
let dismissed = false;
let hasCompleted = false;
let allowed = true;
let remoteEnabled: boolean | undefined = false;
let automations: unknown[] | undefined = [];
let githubUser: { connection: unknown; available: boolean } | undefined = {
	connection: null,
	available: true,
};
let tried = 0;
let cloudOnboarded: boolean | undefined = false;
const requestOpen = mock(
	(_request: { userId: string; organizationId: string; trigger: string }) => {},
);
const navigate = mock(async (_options: { to: string }) => {});
const gateFeature = mock((_feature: string, start: () => Promise<void>) => {
	if (allowed) return start();
});
mock.module("@tanstack/react-router", () => ({
	...router,
	useNavigate: () => navigate,
}));
mock.module("renderer/components/Paywall", () => ({
	GATED_FEATURES,
	usePaywall: () => ({ hasAccess: () => paid, isReady, gateFeature }),
}));
mock.module("renderer/lib/electron-trpc", () => ({
	electronTrpc: {
		settings: {
			getExposeHostServiceViaRelay: {
				useQuery: () => ({ data: remoteEnabled }),
			},
		},
	},
}));
mock.module("renderer/lib/cloud-trpc", () => ({
	cloudTrpc: {
		automation: { list: { useQuery: () => ({ data: automations }) } },
		githubUser: { get: { useQuery: () => ({ data: githubUser }) } },
		userSettings: {
			get: {
				useQuery: () => ({
					data: cloudOnboarded === undefined ? undefined : { cloudOnboarded },
				}),
			},
		},
	},
}));
mock.module("renderer/lib/auth-client", () => ({
	authClient: { useSession: () => ({ data: { user: { id: "user-1" } } }) },
}));
mock.module("renderer/hooks/useActiveOrganizationId", () => ({
	useActiveOrganizationId: () => "org-1",
}));
mock.module(
	"renderer/routes/_authenticated/stores/cloudOnboardingStore",
	() => ({
		useCloudOnboardingStore: (
			select: (state: { requestOpen: typeof requestOpen }) => unknown,
		) => select({ requestOpen }),
	}),
);
mock.module("renderer/stores/getting-started", () => ({
	useGettingStartedStore: () => ({
		tried,
		dismissed,
		hasCompleted,
		complete: () => {},
		dismiss: () => {},
	}),
}));

const { useGettingStartedCard } = await import("../useGettingStartedCard");
let card: ReturnType<typeof useGettingStartedCard>;
function Probe() {
	card = useGettingStartedCard();
	return null;
}
function props() {
	return (
		card?.children as ReactElement<{
			onStart: (step: number) => void;
			completed: number;
			steps: { to: string }[];
		}>
	).props;
}
beforeEach(() => {
	paid = true;
	isReady = true;
	dismissed = false;
	hasCompleted = false;
	allowed = true;
	remoteEnabled = false;
	automations = [];
	githubUser = { connection: null, available: true };
	tried = 0;
	cloudOnboarded = false;
	requestOpen.mockClear();
	navigate.mockClear();
	gateFeature.mockClear();
});

describe("Pro getting-started card", () => {
	test("shows for paid plans only after billing resolves, and honors dismissal", () => {
		renderToStaticMarkup(<Probe />);
		expect(card).not.toBeNull();
		paid = false;
		renderToStaticMarkup(<Probe />);
		expect(card).toBeNull();
		paid = true;
		isReady = false;
		renderToStaticMarkup(<Probe />);
		expect(card).toBeNull();
		isReady = true;
		dismissed = true;
		renderToStaticMarkup(<Probe />);
		expect(card).toBeNull();
	});
	test("opens the setup destinations without completing them", () => {
		renderToStaticMarkup(<Probe />);
		for (const [index, feature] of [
			GATED_FEATURES.REMOTE_ACCESS,
			GATED_FEATURES.MOBILE_APP,
			GATED_FEATURES.AUTOMATIONS,
			GATED_FEATURES.CLOUD_WORKSPACES,
		].entries()) {
			props().onStart(index);
			expect(gateFeature).toHaveBeenLastCalledWith(
				feature,
				expect.any(Function),
			);
			expect(navigate).toHaveBeenLastCalledWith({
				to: [
					"/settings/security",
					"/settings/mobile",
					"/automations",
					"/settings/connections",
				][index],
			});
		}
		expect(props().completed).toBe(0);
		props().onStart(4);
		expect(gateFeature).toHaveBeenLastCalledWith(
			GATED_FEATURES.CLOUD_WORKSPACES,
			expect.any(Function),
		);
		expect(requestOpen).toHaveBeenLastCalledWith({
			userId: "user-1",
			organizationId: "org-1",
			trigger: "checklist",
		});
	});
	test("ticks Set up cloud once cloud onboarding is done", () => {
		cloudOnboarded = true;
		renderToStaticMarkup(<Probe />);
		expect(props().completed).toBe(16);
	});
	test("tracks live remote and automation state independently of old stored progress", () => {
		tried = 6;
		renderToStaticMarkup(<Probe />);
		expect(props().completed).toBe(0);
		remoteEnabled = true;
		automations = [{ id: "automation" }];
		githubUser = { connection: { login: "ada" }, available: true };
		cloudOnboarded = true;
		renderToStaticMarkup(<Probe />);
		expect(props().completed).toBe(30);
		tried = 1;
		renderToStaticMarkup(<Probe />);
		expect(card).toBeNull();
		githubUser = { connection: null, available: true };
		remoteEnabled = false;
		automations = [];
		cloudOnboarded = false;
		renderToStaticMarkup(<Probe />);
		expect(props().completed).toBe(1);
	});
	test("counts a connected GitHub account, or one that cannot be connected", () => {
		githubUser = { connection: { login: "ada" }, available: true };
		renderToStaticMarkup(<Probe />);
		expect(props().completed).toBe(8);
		githubUser = { connection: null, available: false };
		renderToStaticMarkup(<Probe />);
		expect(props().completed).toBe(8);
	});
	test("hides on first completion of every step", () => {
		remoteEnabled = true;
		automations = [{ id: "automation" }];
		githubUser = { connection: { login: "ada" }, available: true };
		cloudOnboarded = true;
		renderToStaticMarkup(<Probe />);
		expect(card).not.toBeNull();
		tried = 1;
		renderToStaticMarkup(<Probe />);
		expect(card).toBeNull();
	});
	test("keeps completed onboarding dismissed and allows explicitly reopening it", () => {
		hasCompleted = true;
		dismissed = true;
		renderToStaticMarkup(<Probe />);
		expect(card).toBeNull();
		dismissed = false;
		remoteEnabled = true;
		automations = [{ id: "automation" }];
		githubUser = { connection: { login: "ada" }, available: true };
		cloudOnboarded = true;
		tried = 1;
		renderToStaticMarkup(<Probe />);
		expect(card).not.toBeNull();
	});
	test("does not infer setup from missing query data", () => {
		remoteEnabled = undefined;
		automations = undefined;
		githubUser = undefined;
		cloudOnboarded = undefined;
		renderToStaticMarkup(<Probe />);
		expect(props().completed).toBe(0);
	});
	test("does not navigate when entitlement is revoked before clicking", () => {
		renderToStaticMarkup(<Probe />);
		allowed = false;
		props().onStart(1);
		expect(navigate).not.toHaveBeenCalled();
	});
});
