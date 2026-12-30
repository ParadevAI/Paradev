import { afterEach, expect, mock, test } from "bun:test";
import type { UsageLimitAction } from "@superset/chat/protocol";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render } from "@testing-library/react";
import type { ComponentProps } from "react";
import type { RouterAccount } from "renderer/hooks/host-service/useHostAgentRouter";
import {
	HOST_USAGE_QUOTA_QUERY_KEY,
	type UsageAccount,
} from "renderer/hooks/host-service/useHostUsageQuota";
import { UsageLimitNotice } from "./UsageLimitNotice";

afterEach(cleanup);

const HOUR_MS = 60 * 60 * 1000;

function renderNotice(
	props: ComponentProps<typeof UsageLimitNotice>,
	accounts: UsageAccount[] = [],
	routerAccounts: RouterAccount[] = [],
	localDefaultAgents: string[] = [],
) {
	const hostUrl = props.accountSwitch?.hostUrl ?? null;
	const client = new QueryClient({
		defaultOptions: { queries: { staleTime: Number.POSITIVE_INFINITY } },
	});
	client.setQueryData([...HOST_USAGE_QUOTA_QUERY_KEY, hostUrl], accounts);
	client.setQueryData(["host-agent-router", "accounts", hostUrl], {
		accounts: routerAccounts,
		localDefaultAgents,
	});
	return render(
		<QueryClientProvider client={client}>
			<UsageLimitNotice {...props} />
		</QueryClientProvider>,
	);
}

test("while the window is closed it names the limit and model and offers to resume at the reset", () => {
	const onRespond = mock<(action: UsageLimitAction) => void>();
	const view = renderNotice({
		limit: {
			hitAtMs: Date.now(),
			resetsAtMs: Date.now() + 2 * HOUR_MS,
			window: "five_hour",
			model: "claude-sonnet-5-5",
		},
		modelLabel: "Sonnet 5.5",
		onRespond,
	});
	const text = view.container.textContent ?? "";
	expect(text).toContain("5-hour limit reached");
	expect(text).toContain("Sonnet 5.5 · Resets in 2h");
	fireEvent.click(view.getByText("Resume at reset"));
	expect(onRespond.mock.calls).toEqual([["resume_at_reset"]]);
});

test("an armed resume can be cancelled", () => {
	const onRespond = mock<(action: UsageLimitAction) => void>();
	const view = renderNotice({
		limit: {
			hitAtMs: Date.now(),
			resetsAtMs: Date.now() + HOUR_MS,
			resumeAtReset: true,
		},
		onRespond,
	});
	fireEvent.click(view.getByText("Resuming at reset"));
	expect(onRespond.mock.calls).toEqual([["cancel_resume_at_reset"]]);
});

test("once the window is open, or when no reset is known, it offers to resume now", () => {
	const onRespond = mock<(action: UsageLimitAction) => void>();
	const view = renderNotice({
		limit: { hitAtMs: Date.now() - HOUR_MS, resetsAtMs: Date.now() - 1 },
		onRespond,
	});
	expect(view.container.textContent).toContain("Limit has reset");
	fireEvent.click(view.getByText("Resume"));
	fireEvent.click(view.getByLabelText("Dismiss the usage limit notice"));
	expect(onRespond.mock.calls).toEqual([["resume"], ["dismiss"]]);

	cleanup();
	const bare = renderNotice({ limit: { hitAtMs: Date.now() }, onRespond });
	expect(bare.container.textContent).not.toContain("Resets");
	expect(bare.getByText("Resume")).toBeTruthy();
});

test("after the reset, an armed resume counts down to when it sends and can still be cancelled", () => {
	const onRespond = mock<(action: UsageLimitAction) => void>();
	const view = renderNotice({
		limit: {
			hitAtMs: Date.now() - HOUR_MS,
			resetsAtMs: Date.now() - 5_000,
			resumeAtReset: true,
			resumesAtMs: Date.now() + 25_000,
		},
		onRespond,
	});
	expect(view.container.textContent).toContain("Limit has reset");
	expect(view.container.querySelector("output")?.textContent).toBe(
		"Usage limit reached",
	);
	fireEvent.click(view.getByText("Resuming in 25s"));
	expect(onRespond.mock.calls).toEqual([["cancel_resume_at_reset"]]);
});

test("the account menu is only for agents whose logins the host can switch", () => {
	const plain = renderNotice({
		limit: { hitAtMs: Date.now() },
		onRespond: () => undefined,
	});
	expect(plain.queryByLabelText("Switch account")).toBeNull();
	cleanup();
	const claude = renderNotice({
		limit: { hitAtMs: Date.now() },
		onRespond: () => undefined,
		accountSwitch: { agent: "claude", hostUrl: null },
	});
	expect(claude.getByLabelText("Switch account").textContent).toBe("Account");
});

function account(selection: string | null, isDefault: boolean): UsageAccount {
	return {
		agent: "claude",
		credentialKind: "subscription",
		accountKey: selection ?? "system",
		sourceLabel: selection ?? "System",
		email: selection === null ? "running@example.com" : "default@example.com",
		plan: null,
		status: "ok",
		statusDetail: null,
		windows: [],
		creditsBalance: null,
		extraUsage: null,
		selection,
		isDefault,
		fetchedAt: new Date(),
	};
}

test("the account menu identifies the session's captured login even after the host default changes", async () => {
	const current = account(null, false);
	const next = account("/profiles/next", true);
	const view = renderNotice(
		{
			limit: { hitAtMs: 1 },
			onRespond: () => undefined,
			accountSwitch: {
				agent: "claude",
				hostUrl: null,
				sessionAccount: {
					agent: "claude",
					selection: null,
					credentialKind: "subscription",
					identity: "captured",
					email: "running@example.com",
				},
				onSwitch: async () => undefined,
			},
		},
		[current, next],
	);
	const trigger = view.getByLabelText("Switch account");
	expect(trigger.textContent).toBe("running@example.com");
	fireEvent.keyDown(trigger, { key: "Enter" });
	const running = await view.findByRole("menuitem", {
		name: "running@example.com",
	});
	const hostDefault = view.getByRole("menuitem", {
		name: "default@example.com",
	});
	expect(running.getAttribute("aria-disabled")).toBe("true");
	expect(hostDefault.getAttribute("aria-disabled")).not.toBe("true");
});

test("an unknown session account is not inferred from the host default", () => {
	const view = renderNotice(
		{
			limit: { hitAtMs: 1 },
			onRespond: () => undefined,
			accountSwitch: { agent: "claude", hostUrl: null },
		},
		[account("/profiles/next", true)],
	);
	expect(view.getByLabelText("Switch account").textContent).toBe("Account");
});

const routerAccount = {
	id: "personal",
	agent: "claude",
	kind: "subscription",
	provider: "anthropic",
	label: "personal",
	email: null,
	plan: null,
	hint: "…QAAA",
	isDefault: true,
	priority: 1,
	status: "ok",
	statusDetail: null,
	quota: [
		{ id: "seven_day", label: "Weekly", usedPercent: 49, resetsAt: null },
	],
	quotaAt: null,
	expiresAt: null,
	lastUsedAt: null,
	createdAt: "2026-12-01T00:00:00.000Z",
} satisfies RouterAccount;

const onSystemLogin = {
	agent: "claude" as const,
	selection: null,
	credentialKind: "subscription" as const,
	identity: "running",
	email: "running@example.com",
};

function openMenu(
	accounts: UsageAccount[],
	routerAccounts: RouterAccount[],
	localDefaultAgents: string[] = [],
) {
	const view = renderNotice(
		{
			limit: { hitAtMs: 1 },
			onRespond: () => undefined,
			accountSwitch: {
				agent: "claude",
				hostUrl: null,
				sessionAccount: onSystemLogin,
				onSwitch: async () => {},
			},
		},
		accounts,
		routerAccounts,
		localDefaultAgents,
	);
	fireEvent.keyDown(view.getByLabelText("Switch account"), { key: "Enter" });
	return view;
}

test("with the local login as default, the menu offers router accounts and the session's login stays current", async () => {
	const view = openMenu([account(null, true)], [routerAccount], ["claude"]);
	const routerRow = await view.findByRole("menuitem", { name: /personal/ });
	expect(routerRow.getAttribute("aria-disabled")).toBeNull();
	expect(routerRow.textContent).toContain("49%");
	expect(
		view
			.getByRole("menuitem", { name: /running@example.com/ })
			.getAttribute("aria-disabled"),
	).toBe("true");
});

test("a chat routed through a router account shows that account as current, and the local login as a way out", async () => {
	const view = openMenu([account(null, false)], [routerAccount]);
	expect(view.getByLabelText("Switch account").textContent).toBe("personal");
	const routerRow = await view.findByRole("menuitem", { name: /personal/ });
	expect(routerRow.getAttribute("aria-disabled")).toBe("true");
	expect(
		view
			.getByRole("menuitem", { name: /running@example.com/ })
			.getAttribute("aria-disabled"),
	).toBeNull();
});

test("the session's login stays current when the host lists it under another profile of the same account", async () => {
	const session = { ...account(null, false), quotaIdentity: "same" };
	const alias = {
		...account("/profiles/alias", true),
		email: "running@example.com",
		quotaIdentity: "same",
	};
	const view = openMenu([session, alias], [], ["claude"]);
	const row = await view.findByRole("menuitem", {
		name: /running@example.com/,
	});
	expect(row.getAttribute("aria-disabled")).toBe("true");
});

test("a managed account and a local login with one email are two rows that say which is which", async () => {
	const view = openMenu(
		[account(null, true)],
		[{ ...routerAccount, email: "running@example.com" }],
		["claude"],
	);
	const local = await view.findByRole("menuitem", {
		name: /running@example.com.*System/,
	});
	const managed = view.getByRole("menuitem", {
		name: /running@example.com.*Managed/,
	});
	expect(local.getAttribute("aria-disabled")).toBe("true");
	expect(managed.getAttribute("aria-disabled")).toBeNull();
});

test("a router row shows its name without the credential hint, and a reading over the limit as 100%", async () => {
	const overLimit = {
		...routerAccount,
		status: "limit_reached",
		quota: [
			{ id: "seven_day", label: "Weekly", usedPercent: 101, resetsAt: null },
		],
	} satisfies RouterAccount;
	const view = openMenu([account(null, true)], [overLimit], ["claude"]);
	const routerRow = await view.findByRole("menuitem", { name: /^personal/ });
	expect(routerRow.textContent).toContain("100%");
	expect(routerRow.textContent).not.toContain("101%");
	expect(routerRow.textContent).not.toContain("…QAAA");
});

test("a signed-out account is listed but cannot be picked", async () => {
	const view = openMenu(
		[account(null, true)],
		[{ ...routerAccount, status: "expired" }],
		["claude"],
	);
	const routerRow = await view.findByRole("menuitem", { name: /personal/ });
	expect(routerRow.textContent).toContain("Signed out");
	expect(routerRow.getAttribute("aria-disabled")).toBe("true");
});

test("choosing a router account makes it the router default before the chat restarts", async () => {
	const requests: string[] = [];
	const server = Bun.serve({
		port: 0,
		hostname: "127.0.0.1",
		fetch: async (request) => {
			requests.push(`${new URL(request.url).pathname} ${await request.text()}`);
			return new Response(
				`${JSON.stringify({ json: { 0: [[0], [null, 0, 0]] } })}\n${JSON.stringify({ json: [0, 0, [[{ result: { data: { account: routerAccount } } }]]] })}\n`,
				{
					headers: {
						"content-type": "application/json",
						"access-control-allow-origin": "*",
					},
				},
			);
		},
	});
	const hostUrl = `http://127.0.0.1:${server.port}`;
	let restarted: Promise<unknown> | undefined;
	try {
		const view = renderNotice(
			{
				limit: { hitAtMs: 1 },
				onRespond: () => undefined,
				accountSwitch: {
					agent: "claude",
					hostUrl,
					sessionAccount: onSystemLogin,
					onSwitch: async (setAccount) => {
						restarted = setAccount();
						await restarted;
					},
				},
			},
			[account(null, true)],
			[routerAccount],
			["claude"],
		);
		fireEvent.keyDown(view.getByLabelText("Switch account"), {
			key: "Enter",
		});
		fireEvent.click(await view.findByRole("menuitem", { name: /personal/ }));
		await restarted;
		expect(requests.filter((r) => r.includes("setDefault"))).toEqual([
			expect.stringMatching(
				/^\/trpc\/agentRouter\.setDefault .*"id":"personal"/,
			),
		]);
	} finally {
		await server.stop(true);
	}
});
