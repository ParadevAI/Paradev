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
		queryKey: ["cloud", "user", "myOrganizations"],
		queryFn: () => apiClient.user.myOrganizations.query(),
		staleTime: 30_000,
	});

	const activeOrganization = organizations?.find(
		(org) => org.id === activeOrganizationId,
	);

	const switchOrganization = async (
		organizationId: string,
	): Promise<boolean> => {
		if (organizationId === activeOrganizationId) return true;
		try {
			const { error } = await authClient.organization.setActive({
				organizationId,
			});
			if (error) throw error;
			router.replace("/(authenticated)/(home)");
			return true;
		} catch (error) {
			console.error(
				"[organization/switch] Failed to switch organization:",
				error,
			);
			return false;
		}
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
