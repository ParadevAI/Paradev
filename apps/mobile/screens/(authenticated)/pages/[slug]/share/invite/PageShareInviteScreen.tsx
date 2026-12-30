import { useLocalSearchParams } from "expo-router";
import {
	ShareInviteScreen,
	useShareDirectory,
} from "@/screens/(authenticated)/components/ShareAccess";
import { usePageQuery } from "../../../hooks/usePages";
import {
	usePageGranteesQuery,
	usePageShareMutations,
} from "../../hooks/usePageSharing";
import { usePageShareRoles } from "../hooks/usePageShareRoles";

export function PageShareInviteScreen() {
	const { slug } = useLocalSearchParams<{ slug: string }>();
	const page = usePageQuery(slug);
	const sharing = usePageGranteesQuery(page.data?.id);
	const mutations = usePageShareMutations(page.data?.id);
	const share = useShareDirectory();
	const roles = usePageShareRoles();

	return (
		<ShareInviteScreen
			directory={share.directory}
			directoryLoad={share.directoryLoad}
			grantees={sharing.data?.grantees ?? []}
			ownerId={page.data?.createdByUserId ?? null}
			organizationName={share.organizationName}
			inviteNew={share.inviteNew}
			roles={roles}
			defaultRole="comment"
			onUpgrade={share.onUpgrade}
			onSubmit={(request) =>
				share.share(request, (grantees, role) =>
					mutations.add.mutateAsync({
						grantees,
						role: role === "view" ? "view" : "comment",
					}),
				)
			}
		/>
	);
}
