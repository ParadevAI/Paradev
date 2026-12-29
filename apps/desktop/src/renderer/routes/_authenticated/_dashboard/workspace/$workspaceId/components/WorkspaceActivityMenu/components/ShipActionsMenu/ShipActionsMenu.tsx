import { Trans, useLingui } from "@lingui/react/macro";
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger,
} from "@superset/ui/dropdown-menu";
import { Ellipsis, EyeOff } from "lucide-react";
import { useRef, useState } from "react";
import {
	VscGitCommit,
	VscGitPullRequest,
	VscGitPullRequestCreate,
	VscGitPullRequestDraft,
	VscRepoPush,
} from "react-icons/vsc";
import type { PullRequestMergeFlow } from "renderer/routes/_authenticated/_dashboard/pull-requests/hooks/usePullRequestMergeFlow";
import type {
	PullRequestMergeMethod,
	PullRequestTarget,
} from "renderer/routes/_authenticated/_dashboard/pull-requests/utils/pullRequestClient";
import { PullRequestMergeMenuSection } from "../../../PullRequestMergeMenuSection";

export type ShipView = "commit" | "pr";
export type ShipMenuChoice = ShipView | "draft-pr";

export interface PullRequestMenuActions {
	target: PullRequestTarget | null;
	flow: PullRequestMergeFlow;
	canMarkReady: boolean;
	canMerge: boolean;
	isQueued: boolean;
	isMarkingReady: boolean;
	isMerging: boolean;
	onMarkReady: () => void;
	onMerge: (method: PullRequestMergeMethod) => void;
}

const MENU_WIDTH = 224;
const MENU_GAP = 8;

interface MenuPlacement {
	side: "left" | "bottom";
	offset: number;
}

export function ShipActionsMenu({
	canCommit,
	canPush,
	canCreatePr,
	hasCommitsAhead,
	isBusy,
	onOpenView,
	onPush,
	onNoCommitsAhead,
	onHide,
	pullRequest,
	triggerLabel,
}: {
	canCommit: boolean;
	canPush: boolean;
	canCreatePr: boolean;
	hasCommitsAhead: boolean;
	isBusy: boolean;
	onOpenView: (choice: ShipMenuChoice) => void;
	onPush: () => void;
	onNoCommitsAhead: () => void;
	onHide?: () => void;
	pullRequest?: PullRequestMenuActions;
	triggerLabel?: string;
}) {
	const { t } = useLingui();
	// Opening a form from a menu item has to wait for the menu's focus scope
	// to close, or the menu takes focus back from the form's autofocused field.
	const pendingViewRef = useRef<ShipMenuChoice | null>(null);
	const pendingHideRef = useRef(false);
	const triggerRef = useRef<HTMLButtonElement>(null);
	const [placement, setPlacement] = useState<MenuPlacement>({
		side: "bottom",
		offset: 4,
	});
	const hasShipActions = canCommit || canPush || canCreatePr;
	const hasPullRequestActions =
		pullRequest !== undefined &&
		(pullRequest.canMarkReady || pullRequest.canMerge || pullRequest.isQueued);
	if (!hasShipActions && !hasPullRequestActions && !onHide) return null;

	return (
		<DropdownMenu
			onOpenChange={(open) => {
				const trigger = triggerRef.current;
				const panel = trigger?.closest("[data-activity-panel]");
				if (!open || !trigger || !panel) return;
				const panelLeft = panel.getBoundingClientRect().left;
				setPlacement(
					panelLeft >= MENU_WIDTH + MENU_GAP * 2
						? {
								side: "left",
								offset:
									trigger.getBoundingClientRect().left - panelLeft + MENU_GAP,
							}
						: { side: "bottom", offset: 4 },
				);
			}}
		>
			<DropdownMenuTrigger asChild>
				<button
					ref={triggerRef}
					type="button"
					aria-label={triggerLabel ?? t({ message: "More actions" })}
					className="flex size-6 shrink-0 items-center justify-center rounded-sm text-muted-foreground outline-none transition-colors hover:bg-accent hover:text-foreground focus-visible:bg-accent data-[state=open]:bg-accent data-[state=open]:text-foreground"
				>
					<Ellipsis className="size-4" strokeWidth={1.5} />
				</button>
			</DropdownMenuTrigger>
			<DropdownMenuContent
				side={placement.side}
				align={placement.side === "left" ? "start" : "end"}
				sideOffset={placement.offset}
				className="w-56"
				onCloseAutoFocus={(event) => {
					if (pendingHideRef.current) {
						pendingHideRef.current = false;
						event.preventDefault();
						onHide?.();
						return;
					}
					const pending = pendingViewRef.current;
					if (!pending) return;
					pendingViewRef.current = null;
					event.preventDefault();
					onOpenView(pending);
				}}
			>
				{canCommit && (
					<DropdownMenuItem
						disabled={isBusy}
						onClick={() => {
							pendingViewRef.current = "commit";
						}}
					>
						<VscGitCommit className="size-4" />
						<Trans>Commit</Trans>
					</DropdownMenuItem>
				)}
				{canPush && (
					<DropdownMenuItem disabled={isBusy} onClick={onPush}>
						<VscRepoPush className="size-4" />
						<Trans>Push</Trans>
					</DropdownMenuItem>
				)}
				{canCreatePr &&
					(["pr", "draft-pr"] as const).map((choice) => (
						<DropdownMenuItem
							key={choice}
							disabled={isBusy}
							className={
								hasCommitsAhead
									? undefined
									: "text-muted-foreground focus:text-muted-foreground"
							}
							onClick={() => {
								if (!hasCommitsAhead) {
									onNoCommitsAhead();
									return;
								}
								pendingViewRef.current = choice;
							}}
						>
							{choice === "pr" ? (
								<>
									<VscGitPullRequestCreate className="size-4" />
									<Trans>Create PR</Trans>
								</>
							) : (
								<>
									<VscGitPullRequestDraft className="size-4" />
									<Trans>Create draft PR</Trans>
								</>
							)}
						</DropdownMenuItem>
					))}
				{pullRequest && hasPullRequestActions && (
					<>
						{hasShipActions && <DropdownMenuSeparator />}
						{pullRequest.canMarkReady && (
							<DropdownMenuItem
								disabled={pullRequest.isMarkingReady}
								onClick={pullRequest.onMarkReady}
							>
								<VscGitPullRequest className="size-4" />
								<Trans>Ready for review</Trans>
							</DropdownMenuItem>
						)}
						{(pullRequest.canMerge || pullRequest.isQueued) && (
							<PullRequestMergeMenuSection
								target={pullRequest.target}
								flow={pullRequest.flow}
								isQueued={pullRequest.isQueued}
								isMergingAlone={pullRequest.isMerging}
								onMergeAlone={pullRequest.onMerge}
								iconClassName="size-4"
							/>
						)}
					</>
				)}
				{onHide && (
					<>
						{(hasShipActions || hasPullRequestActions) && (
							<DropdownMenuSeparator />
						)}
						<DropdownMenuItem
							onClick={() => {
								pendingHideRef.current = true;
							}}
						>
							<EyeOff className="size-4" />
							<Trans>Hide workspace activity</Trans>
						</DropdownMenuItem>
					</>
				)}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
