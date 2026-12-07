import { expect, mock, test } from "bun:test";

const requireSession = mock(async () => ({
	user: { id: "user-1", email: "dev@local.test" },
	session: { activeOrganizationId: "org-a" },
}));
mock.module("../../../../utils/requireSession", () => ({ requireSession }));

const getFeatureFlagPayload = mock(async () => ["github"]);
mock.module("@/lib/posthog-server", () => ({
	posthogServer: { getFeatureFlagPayload },
}));

const { requireOfferedIntegration } = await import(
	"./requireOfferedIntegration"
);

test("reads the user from the layout's session instead of a second lookup", async () => {
	await requireOfferedIntegration("github");

	expect(requireSession).toHaveBeenCalled();
	expect(getFeatureFlagPayload.mock.calls[0]?.[1]).toBe("user-1");
});
