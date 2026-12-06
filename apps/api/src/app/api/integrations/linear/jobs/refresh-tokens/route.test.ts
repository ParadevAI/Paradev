import { expect, mock, test } from "bun:test";
import { db } from "@superset/db/client";
import * as linear from "@superset/trpc/integrations/linear";
import * as syncPolicy from "@superset/trpc/sync-policy";
import * as verifyQstash from "@/lib/verifyQstash";
import { stub } from "../../../../../../../test/stub";

const PAID_ORG = "org-paid";
const FREE_ORG = "org-free";

stub(verifyQstash, { verifyQstashRequest: async () => null });
stub(db, {
	select: () => ({
		from: () => ({
			where: async () => [
				{ id: "conn-paid", organizationId: PAID_ORG },
				{ id: "conn-free", organizationId: FREE_ORG },
			],
		}),
	}),
});
stub(syncPolicy, {
	syncingOrganizationIds: mock(
		async (organizationIds: string[]) =>
			new Set(organizationIds.filter((id) => id !== FREE_ORG)),
	),
});
const refreshLinearToken = mock(async (_connectionId: string) => undefined);
stub(linear, { refreshLinearToken });

const { POST } = await import("./route");

test("refreshes the tokens of organizations the sync policy admits, and only those", async () => {
	const response = await POST(
		new Request(
			"http://localhost/api/integrations/linear/jobs/refresh-tokens",
			{
				method: "POST",
				body: "{}",
			},
		),
	);
	expect(await response.json()).toEqual({ candidates: 1, succeeded: 1 });
	expect(syncPolicy.syncingOrganizationIds).toHaveBeenCalledWith([
		PAID_ORG,
		FREE_ORG,
	]);
	expect(refreshLinearToken.mock.calls).toEqual([["conn-paid"]]);
});
