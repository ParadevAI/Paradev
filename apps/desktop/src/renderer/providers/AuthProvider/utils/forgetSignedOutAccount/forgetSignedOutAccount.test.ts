import { afterEach, expect, test } from "bun:test";
import { ORGANIZATION_HEADER } from "@superset/shared/constants";
import { QueryClient } from "@tanstack/react-query";
import { HOST_ROUTER_ACCOUNTS_QUERY_KEY } from "renderer/hooks/host-service/useHostAgentRouter";
import { HOST_USAGE_QUOTA_QUERY_KEY } from "renderer/hooks/host-service/useHostUsageQuota";
import { getAuthToken, setAuthToken } from "renderer/lib/auth-client";
import {
	getCloudRequestHeaders,
	setCloudOrganizationId,
} from "renderer/lib/cloudRequestContext";
import { forgetSignedOutAccount } from "./forgetSignedOutAccount";

const authTokenBefore = getAuthToken();

afterEach(() => {
	setAuthToken(authTokenBefore);
	setCloudOrganizationId(null);
});

test("the next account does not get the organization of the account that signed out", () => {
	const queryClient = new QueryClient();
	const organizationList = [["organization", "list"], { type: "query" }];
	const windowOrganization = [["window", "getActiveOrg"], { type: "query" }];
	queryClient.setQueryData(organizationList, [{ id: "previous-account-org" }]);
	queryClient.setQueryData(windowOrganization, "previous-account-org");
	setAuthToken("previous-account-token");
	setCloudOrganizationId("previous-account-org");

	forgetSignedOutAccount(queryClient);

	expect(getAuthToken()).toBeNull();
	expect(getCloudRequestHeaders()[ORGANIZATION_HEADER]).toBeUndefined();
	expect(queryClient.getQueryData(organizationList)).toBeUndefined();
	expect(queryClient.getQueryData(windowOrganization)).toBe(
		"previous-account-org",
	);
});

test("the next account does not get the settings of the account that signed out", () => {
	const queryClient = new QueryClient();
	const userSettings = [["userSettings", "get"], { type: "query" }];
	queryClient.setQueryData(userSettings, { experimentalChat: true });

	forgetSignedOutAccount(queryClient);

	expect(queryClient.getQueryData(userSettings)).toBeUndefined();
});

test("sign-out clears managed, saved and local account lists across hosts", () => {
	const client = new QueryClient();
	const keys = [
		[...HOST_ROUTER_ACCOUNTS_QUERY_KEY, "first"],
		[...HOST_ROUTER_ACCOUNTS_QUERY_KEY, "second", "snapshot"],
		[...HOST_USAGE_QUOTA_QUERY_KEY, "first"],
	];
	for (const key of keys) client.setQueryData(key, ["previous"]);
	forgetSignedOutAccount(client);
	for (const key of keys) expect(client.getQueryData(key)).toBeUndefined();
});
