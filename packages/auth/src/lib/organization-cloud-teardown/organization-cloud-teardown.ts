import { APIError } from "better-auth/api";

/** `queued` means some cloud data is still being deleted in a job. */
export type OrganizationCloudTeardown = (
	organizationId: string,
) => Promise<"done" | "queued">;

let teardown: OrganizationCloudTeardown | null = null;

/** Registered by the host of the auth handler: the teardown lives in `@superset/trpc`, which imports this package. */
export function setOrganizationCloudTeardown(
	fn: OrganizationCloudTeardown | null,
): void {
	teardown = fn;
}

/** Lets the organization row go only once its cloud data is gone. */
export async function deleteOrganizationCloudOrRefuse(
	organizationId: string,
): Promise<void> {
	if (!teardown) {
		throw new APIError("INTERNAL_SERVER_ERROR", {
			message: "Organizations cannot be deleted from this server.",
		});
	}
	if ((await teardown(organizationId)) === "queued") {
		throw new APIError("SERVICE_UNAVAILABLE", {
			message:
				"This organization's cloud workspaces are still being deleted. Try again in a few minutes.",
		});
	}
}
