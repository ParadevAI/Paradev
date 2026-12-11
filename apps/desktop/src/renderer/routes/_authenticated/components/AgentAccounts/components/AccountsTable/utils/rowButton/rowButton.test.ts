import { describe, expect, test } from "bun:test";
import type { UsageAccount } from "renderer/hooks/host-service/useHostUsageQuota";
import type { AccountRowActions } from "../../components/AccountRow";
import { rowButton } from "./rowButton";

const actions = { onReconnect: () => {} } as unknown as AccountRowActions;
const account = (over: Partial<UsageAccount>) =>
	({ status: "ok", isDefault: false, ...over }) as UsageAccount;

describe("rowButton", () => {
	test("offers Make default on a usable account that is not the default", () => {
		expect(rowButton(account({}), actions)).toBe("make-default");
		expect(rowButton(account({ isDefault: true }), actions)).toBeNull();
	});

	test("offers Reconnect on a signed-out account, even the default", () => {
		expect(
			rowButton(account({ status: "signed_out", isDefault: true }), actions),
		).toBe("reconnect");
		expect(
			rowButton(account({ status: "token_expired" }), {
				...actions,
				onReconnect: null,
			}),
		).toBeNull();
	});

	test("offers nothing on a read-only table", () => {
		expect(rowButton(account({}), undefined)).toBeNull();
	});
});
