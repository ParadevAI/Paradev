import { Plural, Trans } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import { Link } from "@tanstack/react-router";
import { HiOutlinePlus } from "react-icons/hi2";
import { useInviteMember } from "renderer/routes/_authenticated/hooks/useInviteMember";
import { useSeatCap } from "renderer/routes/_authenticated/hooks/useSeatCap";
import { useSetSettingsSearchQuery } from "renderer/stores/settings-state";

export function InviteMemberButton() {
	const invite = useInviteMember();
	const { limit, scheduled, atLimit } = useSeatCap();
	const setSearchQuery = useSetSettingsSearchQuery();

	if (!invite) {
		return null;
	}

	return (
		<div className="flex items-center gap-3">
			{atLimit && limit !== null && (
				<span className="text-xs text-muted-foreground">
					{scheduled ? (
						<Plural
							value={limit}
							one="Your next plan allows # member."
							other="Your next plan allows # members."
						/>
					) : (
						<Plural
							value={limit}
							one="Your plan allows # member."
							other="Your plan allows # members."
						/>
					)}{" "}
					<Link
						to="/settings/billing"
						onClick={() => setSearchQuery("")}
						className="font-medium text-foreground underline underline-offset-4"
					>
						{scheduled ? (
							<Trans>Manage plan</Trans>
						) : (
							<Trans>Upgrade to Team</Trans>
						)}
					</Link>
				</span>
			)}
			<Button size="sm" onClick={invite} disabled={atLimit} className="gap-1.5">
				<HiOutlinePlus className="h-3.5 w-3.5" />
				<Trans>Invite member</Trans>
			</Button>
		</div>
	);
}
