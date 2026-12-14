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

function rowText(account: UsageAccount) {
	return render(
		React.createElement(AccountRow, {
			account,
			columns: [],
			gridTemplate: "1fr",
			icon: undefined,
			expanded: false,
			onToggle: () => {},
			hideEmails: false,
			showLocalTag: false,
		}),
	).container.textContent;
}

test("a row with an email keeps the name the person typed", () => {
	expect(rowText(routerAccount)).toContain("max · cloud · …BAAA");
	expect(rowText({ ...routerAccount, email: null, plan: null })).toContain(
		"cloud…BAAA",
	);
});
