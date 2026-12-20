import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { authClient } from "@/lib/auth/client";
import { apiClient } from "@/lib/trpc/client";

export function useOrganizations() {
	const router = useRouter();

	const session = authClient.useSession();
	const activeOrganizationId = session.data?.session?.activeOrganizationId;

	const {
		data: organizations,
		isPending,
		isError,
	} = useQuery({
		queryKey: ["cloud", "user", "myOrganizations", session.data?.user.id],
		enabled: !!session.data,
		queryFn: () => apiClient.user.myOrganizations.query(),
		staleTime: 30_000,
	});

	const activeOrganization = organizations?.find(
		(org) => org.id === activeOrganizationId,
	);

	const switchOrganization = async (
		organizationId: string,
	): Promise<boolean> => {
		if (organizationId === activeOrganizationId) {
			await session.refetch();
			return true;
		}
		try {
			const { error } = await authClient.organization.setActive({
				organizationId,
			});
			if (error) throw error;
		} catch (error) {
			console.error(
				"[organization/switch] Failed to switch organization:",
				error,
			);
			// The server may have committed the switch before the response was lost.
			await session.refetch({ query: { disableCookieCache: true } });
			const current = authClient.$store.atoms.session.get().data;
			if (current?.session.activeOrganizationId !== organizationId)
				return false;
			router.replace("/(authenticated)/(home)");
			return true;
		}
		router.replace("/(authenticated)/(home)");
		await session.refetch();
		return true;
	};

	return {
		/**
		 * Distinct from "no organizations": until this settles the caller has
		 * been told nothing, and an empty list would read as an answer.
		 */
		isLoadingOrganizations: isPending,
		organizationsFailed: isError,
		organizations: organizations ?? [],
		activeOrganization,
		activeOrganizationId,
		switchOrganization,
	};
}
