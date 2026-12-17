import { afterEach, expect, test } from "bun:test";
import { ORGANIZATION_HEADER } from "@superset/shared/constants";
import { QueryClient } from "@tanstack/react-query";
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
