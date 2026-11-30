import { useLingui } from "@lingui/react/macro";
import type { ComponentProps } from "react";
import { ShipActionsMenu } from "../ShipActionsMenu";

type ShipActions = Omit<
	ComponentProps<typeof ShipActionsMenu>,
	"pullRequest" | "onHide" | "triggerLabel"
>;

const NO_SHIP_ACTIONS: ShipActions = {
	canCommit: false,
	canPush: false,
	canCreatePr: false,
	hasCommitsAhead: false,
	isBusy: false,
	onOpenView: () => {},
	onPush: () => {},
	onNoCommitsAhead: () => {},
};

export function ActivityMenuHeader({
	title,
	onHide,
	shipActions = NO_SHIP_ACTIONS,
}: {
	title: string;
	onHide: () => void;
	shipActions?: ShipActions;
}) {
	const { t } = useLingui();
	return (
		<div className="flex h-8 items-center justify-between gap-2 pl-2 pr-1">
			<span className="min-w-0 truncate text-xs text-muted-foreground">
				{title}
			</span>
			<ShipActionsMenu
				{...shipActions}
				onHide={onHide}
				triggerLabel={t({ message: "Workspace activity actions" })}
			/>
		</div>
	);
}
