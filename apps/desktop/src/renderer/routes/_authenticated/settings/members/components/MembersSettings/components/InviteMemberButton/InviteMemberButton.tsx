import { Trans } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import { HiOutlinePlus } from "react-icons/hi2";
import { useInviteMember } from "renderer/routes/_authenticated/hooks/useInviteMember";
import { useSeatCap } from "renderer/routes/_authenticated/hooks/useSeatCap";

export function InviteMemberButton() {
	const invite = useInviteMember();
	const { atLimit } = useSeatCap();

	if (!invite) {
		return null;
	}

	return (
		<Button size="sm" onClick={invite} disabled={atLimit} className="gap-1.5">
			<HiOutlinePlus className="h-3.5 w-3.5" />
			<Trans>Invite member</Trans>
		</Button>
	);
}
