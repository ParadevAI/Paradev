import { useLingui } from "@lingui/react/macro";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { Alert } from "react-native";
import { authClient } from "@/lib/auth/client";
import { apiClient } from "@/lib/trpc/client";
import { refreshOrganization } from "./refreshOrganization";

export function useOrganizations() {
	const { t } = useLingui();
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

	const switchOrganization = async (organizationId: string) => {
		if (organizationId === activeOrganizationId) {
			await session.refetch();
			return;
		}
		try {
			const { error } = await authClient.organization.setActive({
				organizationId,
				fetchOptions: { disableSignal: true },
			});
			if (error) throw error;
		} catch (error) {
			console.warn("[organization/switch] Could not confirm switch:", error);
		}

		// The server may have committed the switch before the response was lost.
		const sessionStore = authClient.$store.atoms.session;
		if (await refreshOrganization(sessionStore, organizationId)) {
			router.replace("/(authenticated)/(home)");
		} else {
			Alert.alert(
				sessionStore.get().error
					? t({ message: "Couldn't confirm the organization switch" })
					: t({ message: "Couldn't switch organization" }),
				t({ message: "Check your connection and try again" }),
			);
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
