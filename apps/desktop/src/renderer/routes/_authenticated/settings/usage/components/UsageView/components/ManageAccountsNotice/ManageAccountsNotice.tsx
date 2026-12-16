import { Trans } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import {
	Item,
	ItemActions,
	ItemContent,
	ItemDescription,
	ItemMedia,
	ItemTitle,
} from "@superset/ui/item";
import { Link } from "@tanstack/react-router";
import { LuUserCog } from "react-icons/lu";

export function ManageAccountsNotice({
	workspaceId,
}: {
	workspaceId?: string;
}) {
	return (
		<Item variant="outline" size="sm" role="note">
			<ItemMedia variant="icon">
				<LuUserCog />
			</ItemMedia>
			<ItemContent>
				<ItemTitle>
					<Trans>Your accounts are in Settings → Agents</Trans>
				</ItemTitle>
				<ItemDescription>
					<Trans>
						Add accounts, sign in, and set the order that new agents use. Each
						account shows its usage and limits.
					</Trans>
				</ItemDescription>
			</ItemContent>
			<ItemActions>
				<Button asChild size="sm" variant="outline">
					<Link
						to="/settings/agents"
						search={workspaceId ? { workspaceId } : {}}
					>
						<Trans>Manage accounts</Trans>
					</Link>
				</Button>
			</ItemActions>
		</Item>
	);
}
