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
