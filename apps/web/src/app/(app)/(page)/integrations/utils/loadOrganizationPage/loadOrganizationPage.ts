import { api } from "@/trpc/server";
import { requireSession } from "../../../../utils/requireSession";
import { loadForOrganization } from "../loadForOrganization";

type ServerApi = Awaited<ReturnType<typeof api>>;

export async function loadOrganizationPage<
	R extends Record<string, Promise<unknown>>,
>(read: (trpc: ServerApi, organizationId: string) => R) {
	const [trpc, session] = await Promise.all([api(), requireSession()]);
	return loadForOrganization({
		activeOrganizationId: session.session.activeOrganizationId,
		myOrganization: () => trpc.user.myOrganization.query(),
		read: (organizationId) => read(trpc, organizationId),
	});
}
