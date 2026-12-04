import { expect, mock, test } from "bun:test";
import { db } from "@superset/db/client";
import * as syncPolicy from "@superset/trpc/sync-policy";
import { Client } from "@upstash/qstash";
import * as suspension from "@/lib/github/suspension";
import * as verifyQstash from "@/lib/verifyQstash";
import { stub } from "../../../../../../test/stub";

const PAID_ORG = "org-paid";
const FREE_ORG = "org-free";

stub(verifyQstash, { verifyQstashRequest: async () => null });

const suspendedInstallations = [
	{ id: "inst-paid", installationId: 1, organizationId: PAID_ORG },
	{ id: "inst-free", installationId: 2, organizationId: FREE_ORG },
];
let selects = 0;
stub(db, {
	select: () => ({
		from: () => ({
			where: async () => (++selects === 2 ? suspendedInstallations : []),
		}),
	}),
});
stub(syncPolicy, {
	organizationSyncs: () => undefined,
	syncingOrganizationIds: mock(
		async (organizationIds: string[]) =>
			new Set(organizationIds.filter((id) => id !== FREE_ORG)),
	),
});
stub(suspension, { appPlacedSuspension: async () => true });
const published = mock(async (_message: { body: unknown }) => ({}));
stub(Client.prototype, { publishJSON: published });

const { POST } = await import("./route");

test("resumes the suspended GitHub installations of organizations the sync policy admits", async () => {
	const response = await POST(
		new Request("http://localhost/api/integrations/jobs/suspend", {
			method: "POST",
			body: "{}",
		}),
	);
	const { github } = (await response.json()) as { github: { resumed: number } };
	expect(github.resumed).toBe(1);
	expect(syncPolicy.syncingOrganizationIds).toHaveBeenCalledWith(
		[PAID_ORG, FREE_ORG],
		syncPolicy.failClosedPlanReader,
	);
	expect(published.mock.calls[0]?.[0].body).toEqual({
		installationDbId: "inst-paid",
		organizationId: PAID_ORG,
	});
});
