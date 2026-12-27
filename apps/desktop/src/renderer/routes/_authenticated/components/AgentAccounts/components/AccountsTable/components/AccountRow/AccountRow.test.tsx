import { afterEach, expect, test } from "bun:test";
import type { UsageAccount } from "renderer/hooks/host-service/useHostUsageQuota";

(
	globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const { cleanup, render } = await import("@testing-library/react");
const React = await import("react");
const { AccountRow } = await import("./AccountRow");

afterEach(cleanup);

const routerAccount: UsageAccount = {
	agent: "claude",
	credentialKind: "subscription",
	accountKey: "router:cloud",
	sourceLabel: "…BAAA",
	label: "cloud",
	email: "kiet@work.example",
	plan: "max",
	status: "ok",
	statusDetail: null,
	windows: [],
	creditsBalance: null,
	extraUsage: null,
	selection: null,
	isDefault: false,
	fetchedAt: new Date(0),
};

function rowText(account: UsageAccount, expanded = false, hideEmails = false) {
	return render(
		React.createElement(AccountRow, {
			account,
			columns: [],
			gridTemplate: "1fr",
			icon: undefined,
			expanded,
			onToggle: () => {},
			hideEmails,
			showLocalTag: false,
		}),
	).container.textContent;
}

test("a router row keeps the typed name under its email and shows the hint only in its details", () => {
	expect(rowText(routerAccount)).toContain("max · cloud");
	expect(rowText(routerAccount)).not.toContain("…BAAA");
	expect(rowText(routerAccount, true)).toContain("…BAAA");
});

test("Hide emails also hides a typed name that is an email", () => {
	const typedEmail = { ...routerAccount, label: "kiet@home.example" };
	expect(rowText(typedEmail, false, true)).not.toContain("@");
	expect(rowText({ ...typedEmail, email: null }, false, true)).not.toContain(
		"@",
	);
	expect(rowText(routerAccount, false, true)).toContain("max · cloud");
});

test("a local login keeps its profile under the name", () => {
	expect(
		rowText({
			...routerAccount,
			accountKey: "/home/.claude-work",
			sourceLabel: "~/.claude-work",
			label: undefined,
		}),
	).toContain("max · ~/.claude-work");
});

test("an API key of an agent Paradev does not manage says Billed per token once and has no details", () => {
	const opencodeKey: UsageAccount = {
		...routerAccount,
		agent: "opencode",
		accountKey: "~/.local/share/opencode/auth.json#anthropic",
		credentialKind: "api_key",
		sourceLabel: "~/.local/share/opencode",
		label: undefined,
		email: null,
		plan: null,
	};
	const view = render(
		React.createElement(AccountRow, {
			account: opencodeKey,
			columns: [],
			gridTemplate: "1fr",
			icon: undefined,
			expanded: true,
			onToggle: () => {},
			hideEmails: false,
			showLocalTag: false,
		}),
	);
	expect(view.container.textContent?.match(/Billed per token/g)).toHaveLength(
		1,
	);
	expect(view.queryByLabelText("Show details")).toBeNull();
});

test("a Claude Code API key keeps its details", () => {
	const claudeKey = { ...routerAccount, credentialKind: "api_key" as const };
	expect(rowText(claudeKey, true)).toContain("View usage");
});
