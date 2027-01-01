import { describe, expect, it } from "bun:test";
import type { RouterAccount } from "renderer/hooks/host-service/useHostAgentRouter";
import type { UsageLogins } from "renderer/routes/_authenticated/components/AgentAccounts/hooks/useHostUsageLogins";
import { agentSignInState } from "./agentSignInState";

function logins(overrides: Partial<UsageLogins>): UsageLogins {
	return {
		homeDir: "/home/test",
		claudeDefaultFingerprint: null,
		claudeDefaultSignedIn: false,
		claude: [],
		codex: [],
		claudeDefaultEmail: "person@example.com",
		...overrides,
	};
}

function routerAccount(overrides: Partial<RouterAccount>): RouterAccount {
	return {
		id: "11111111-1111-4111-8111-111111111111",
		agent: "claude",
		kind: "subscription",
		provider: "anthropic",
		label: "Claude Code",
		email: null,
		plan: null,
		hint: "…fgAA",
		isDefault: true,
		priority: 0,
		status: "ok",
		statusDetail: null,
		quota: [],
		quotaAt: null,
		expiresAt: null,
		lastUsedAt: null,
		createdAt: "2026-12-01T00:00:00.000Z",
		...overrides,
	};
}

const signedOut = logins({ claudeDefaultEmail: null });

describe("agentSignInState", () => {
	it("reads Grok's own login independently of the other agents", () => {
		const accounts = [routerAccount({})];
		for (const signedIn of [true, false, undefined]) {
			expect(
				agentSignInState("grok", signedOut, { accounts }, signedIn),
			).toEqual({
				signedIn: signedIn ?? null,
				account: null,
				viaRouter: false,
			});
		}
	});

	it("keeps Claude signed in while its access token has lapsed", () => {
		expect(
			agentSignInState(
				"claude",
				logins({ claudeDefaultFingerprint: null, claudeDefaultSignedIn: true }),
				null,
			),
		).toEqual({
			signedIn: true,
			account: "person@example.com",
			viaRouter: false,
		});
	});

	it("falls back to the fingerprint on hosts without claudeDefaultSignedIn", () => {
		const { claudeDefaultSignedIn: _, ...older } = logins({
			claudeDefaultFingerprint: "abc",
		});
		expect(
			agentSignInState("claude", older as UsageLogins, null).signedIn,
		).toBe(true);
	});

	it("is signed in through a usable added account without a local login", () => {
		expect(
			agentSignInState("claude", signedOut, {
				accounts: [routerAccount({})],
				localDefaultAgents: [],
			}),
		).toEqual({
			signedIn: true,
			account: "Claude Code",
			viaRouter: true,
		});
	});

	it("uses the local login when it is the default on this machine", () => {
		expect(
			agentSignInState("claude", signedOut, {
				accounts: [routerAccount({})],
				localDefaultAgents: ["claude"],
			}).signedIn,
		).toBe(false);
	});

	it("names the next usable added account when the default expired", () => {
		expect(
			agentSignInState("claude", signedOut, {
				accounts: [
					routerAccount({ status: "expired" }),
					routerAccount({
						id: "22222222-2222-4222-8222-222222222222",
						isDefault: false,
						priority: 1,
						email: "alex@work.example",
					}),
				],
			}).account,
		).toBe("alex@work.example");
	});

	it("ignores expired added accounts", () => {
		expect(
			agentSignInState("claude", signedOut, {
				accounts: [routerAccount({ status: "expired" })],
			}).signedIn,
		).toBe(false);
	});

	it("waits for added accounts before it reports signed out", () => {
		expect(agentSignInState("claude", signedOut, undefined).signedIn).toBe(
			null,
		);
	});
});
