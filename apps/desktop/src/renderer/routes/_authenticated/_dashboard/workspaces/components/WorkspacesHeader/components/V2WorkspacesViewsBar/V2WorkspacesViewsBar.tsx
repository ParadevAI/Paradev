import { Trans, useLingui } from "@lingui/react/macro";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
	AlertDialogTrigger,
} from "@superset/ui/alert-dialog";
import { cn } from "@superset/ui/utils";
import { LuBookmark, LuPlus, LuX } from "react-icons/lu";
import { WindowControlsInset } from "renderer/routes/_authenticated/_dashboard/components/WindowControlsInset";
import {
	BUILT_IN_VIEW_ALL,
	BUILT_IN_VIEW_ARCHIVED,
	BUILT_IN_VIEW_CLOUD,
	BUILT_IN_VIEW_NEEDS_ME,
	BUILT_IN_VIEW_WORKING,
	MAX_SAVED_VIEWS,
	useWorkspacesFilterStore,
} from "renderer/routes/_authenticated/_dashboard/workspaces/stores/workspacesFilterStore";
import { SaveViewPopover } from "../../../SaveViewPopover";

interface V2WorkspacesViewsBarProps {
	/** Offers the "Cloud" view; off when the org has no cloud workspaces. */
	cloudEnabled: boolean;
}

export const VIEWS_PANEL_ID = "v2-workspaces-view-panel";
export const viewTabId = (viewId: string) => `v2-workspaces-view-tab-${viewId}`;

const VIEW_BUTTON_CLASS =
	"flex h-8 shrink-0 items-center gap-1.5 rounded-md border px-2.5 text-sm transition-colors";

function revealSelectedTab(tab: HTMLButtonElement | null) {
	if (!tab) return;
	const reveal = () =>
		tab.scrollIntoView({ block: "nearest", inline: "nearest" });
	reveal();
	const list = tab.closest('[role="tablist"]');
	if (!list) return;
	const observer = new ResizeObserver(reveal);
	observer.observe(list);
	return () => observer.disconnect();
}

export function V2WorkspacesViewsBar({
	cloudEnabled,
}: V2WorkspacesViewsBarProps) {
	const { t } = useLingui();
	const activeViewId = useWorkspacesFilterStore((state) => state.activeViewId);
	const savedViews = useWorkspacesFilterStore((state) => state.savedViews);
	const applyView = useWorkspacesFilterStore((state) => state.applyView);
	const deleteView = useWorkspacesFilterStore((state) => state.deleteView);
	const saveAsNewView = useWorkspacesFilterStore(
		(state) => state.saveAsNewView,
	);

	const isAtViewCap = savedViews.length >= MAX_SAVED_VIEWS;

	// Arrow keys move between tabs, as a tablist is expected to.
	const handleTablistKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
		if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(event.key)) return;
		const tabs = Array.from(
			event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]'),
		);
		const index = tabs.indexOf(document.activeElement as HTMLButtonElement);
		if (index === -1) return;
		event.preventDefault();
		const step = event.key === "ArrowRight" ? 1 : -1;
		const next =
			event.key === "Home"
				? 0
				: event.key === "End"
					? tabs.length - 1
					: (index + step + tabs.length) % tabs.length;
		tabs[next]?.focus();
	};

	const builtInViews = [
		{ id: BUILT_IN_VIEW_ALL, label: t({ message: "All" }) },
		{ id: BUILT_IN_VIEW_NEEDS_ME, label: t({ message: "Needs me" }) },
		{ id: BUILT_IN_VIEW_WORKING, label: t({ message: "Working" }) },
		...(cloudEnabled
			? [{ id: BUILT_IN_VIEW_CLOUD, label: t({ message: "Cloud" }) }]
			: []),
		{ id: BUILT_IN_VIEW_ARCHIVED, label: t({ message: "Archived" }) },
	];

	const activeSavedView = savedViews.find((view) => view.id === activeViewId);

	const viewButton = (
		view: { id: string; label: string },
		isSaved: boolean,
	) => {
		const isActive = view.id === activeViewId;
		return (
			<span key={view.id} className="flex shrink-0 items-center">
				<button
					type="button"
					role="tab"
					ref={isActive ? revealSelectedTab : undefined}
					title={isSaved ? view.label : undefined}
					id={viewTabId(view.id)}
					aria-selected={isActive}
					aria-controls={VIEWS_PANEL_ID}
					tabIndex={isActive ? 0 : -1}
					onClick={() => applyView(view.id)}
					className={cn(
						VIEW_BUTTON_CLASS,
						isActive
							? "border-border bg-muted text-foreground"
							: "border-transparent text-muted-foreground hover:bg-accent/50 hover:text-foreground",
					)}
				>
					{isSaved ? (
						<LuBookmark
							className={cn(
								"size-3",
								isActive ? "text-primary" : "text-muted-foreground/70",
							)}
						/>
					) : null}
					<span className="max-w-[12rem] truncate">{view.label}</span>
				</button>
			</span>
		);
	};

	return (
		<div className="flex h-11 items-center gap-1 border-t border-border/60 px-6 @max-md:px-3">
			{/* Only tabs live in the tablist; delete and "New view" sit beside it. */}
			<div
				role="tablist"
				aria-label={t({ message: "Workspace views" })}
				onKeyDown={handleTablistKeyDown}
				className="flex min-w-0 items-center gap-1 overflow-x-auto hide-scrollbar"
			>
				{builtInViews.map((view) => viewButton(view, false))}
				{savedViews.length > 0 ? (
					<>
						<span aria-hidden className="mx-1.5 h-4 w-px shrink-0 bg-border" />
						{savedViews.map((view) =>
							viewButton({ id: view.id, label: view.name }, true),
						)}
					</>
				) : null}
			</div>
			{activeSavedView ? (
				<AlertDialog>
					<AlertDialogTrigger asChild>
						<button
							type="button"
							aria-label={t({ message: `Delete view ${activeSavedView.name}` })}
							title={t({ message: `Delete view ${activeSavedView.name}` })}
							className={cn(
								VIEW_BUTTON_CLASS,
								"-ml-0.5 border-transparent px-1.5 text-muted-foreground hover:bg-accent/50 hover:text-foreground",
							)}
						>
							<LuX className="size-3" />
						</button>
					</AlertDialogTrigger>
					<AlertDialogContent>
						<AlertDialogHeader>
							<AlertDialogTitle>
								<Trans>Delete this view?</Trans>
							</AlertDialogTitle>
							<AlertDialogDescription>
								<Trans>
									“{activeSavedView.name}” and its filters are removed. The
									workspaces are not affected.
								</Trans>
							</AlertDialogDescription>
						</AlertDialogHeader>
						<AlertDialogFooter>
							<AlertDialogCancel>
								<Trans>Cancel</Trans>
							</AlertDialogCancel>
							<AlertDialogAction onClick={() => deleteView(activeSavedView.id)}>
								<Trans>Delete</Trans>
							</AlertDialogAction>
						</AlertDialogFooter>
					</AlertDialogContent>
				</AlertDialog>
			) : null}
			<span className="flex-1" />
			{activeViewId === BUILT_IN_VIEW_ARCHIVED ? null : (
				<SaveViewPopover
					onSave={saveAsNewView}
					trigger={
						<button
							type="button"
							disabled={isAtViewCap}
							title={
								isAtViewCap
									? t({ message: `Up to ${MAX_SAVED_VIEWS} saved views` })
									: t({ message: "New view" })
							}
							className={cn(
								VIEW_BUTTON_CLASS,
								"-mr-2.5 border-transparent text-muted-foreground hover:bg-accent/50 hover:text-foreground disabled:opacity-50 disabled:hover:bg-transparent",
							)}
						>
							<LuPlus className="size-3.5" />
							<span className="@max-2xl:sr-only">
								<Trans>New view</Trans>
							</span>
						</button>
					}
				/>
			)}
			<span className="ml-1 flex h-full shrink-0">
				<WindowControlsInset />
			</span>
		</div>
	);
}
