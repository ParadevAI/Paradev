import { Trans } from "@lingui/react/macro";
import { Button } from "@superset/ui/button";
import {
	Empty,
	EmptyDescription,
	EmptyHeader,
	EmptyMedia,
	EmptyTitle,
} from "@superset/ui/empty";
import { Skeleton } from "@superset/ui/skeleton";
import { LuArchive, LuFileText, LuPlus, LuSearchX } from "react-icons/lu";
import { THUMBNAIL_ASPECT_RATIO } from "renderer/routes/_authenticated/_dashboard/components/PageThumbnail";
import { PageCard, type PageCardItem } from "./components/PageCard";

const SKELETON_KEYS = [
	"skeleton-a",
	"skeleton-b",
	"skeleton-c",
	"skeleton-d",
	"skeleton-e",
	"skeleton-f",
] as const;

interface PagesGridProps {
	onCreate: () => void;
	isCreating: boolean;
	pages: PageCardItem[];
	pinnedPageIds: ReadonlySet<string>;
	currentUserId: string | undefined;
	isPending: boolean;
	error?: string;
	hasFilters: boolean;
	archived: boolean;
	onOpen: (page: PageCardItem, event: React.MouseEvent) => void;
	onTogglePin: (pageId: string) => void;
	onSetArchived: (pageId: string, archived: boolean) => Promise<void>;
	onRequestDelete: (page: PageCardItem, menuButton: HTMLElement | null) => void;
	onDuplicate: (pageId: string, title: string) => Promise<void>;
}

export function PagesGrid({
	onCreate,
	isCreating,
	pages,
	pinnedPageIds,
	currentUserId,
	isPending,
	error,
	hasFilters,
	archived,
	onOpen,
	onTogglePin,
	onSetArchived,
	onRequestDelete,
	onDuplicate,
}: PagesGridProps) {
	if (isPending) {
		return (
			<div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
				{SKELETON_KEYS.map((key) => (
					<div
						key={key}
						className="flex flex-col overflow-hidden rounded-lg border border-border"
					>
						<Skeleton
							className="w-full rounded-none"
							style={{ aspectRatio: THUMBNAIL_ASPECT_RATIO }}
						/>
						<div className="flex flex-col gap-2 border-border/60 border-t px-3 py-2.5">
							<Skeleton className="h-4 w-2/3" />
							<Skeleton className="h-3 w-1/3" />
						</div>
					</div>
				))}
			</div>
		);
	}

	if (error) {
		return <p className="mt-6 text-muted-foreground text-sm">{error}</p>;
	}

	if (pages.length === 0 && archived && !hasFilters) {
		return (
			<Empty className="my-auto min-h-80 border-0 py-20 md:py-20">
				<EmptyHeader>
					<EmptyMedia variant="icon">
						<LuArchive className="size-5" />
					</EmptyMedia>
					<EmptyTitle>
						<Trans>No archived pages</Trans>
					</EmptyTitle>
					<EmptyDescription>
						<Trans>Pages you archive are kept here.</Trans>
					</EmptyDescription>
				</EmptyHeader>
			</Empty>
		);
	}

	if (pages.length === 0) {
		return (
			<Empty className="my-auto min-h-80 border-0 py-20 md:py-20">
				<EmptyHeader>
					<EmptyMedia variant="icon">
						{hasFilters ? (
							<LuSearchX className="size-5" />
						) : (
							<LuFileText className="size-5" />
						)}
					</EmptyMedia>
					<EmptyTitle>
						{hasFilters ? (
							<Trans>No pages match</Trans>
						) : (
							<Trans>No pages yet</Trans>
						)}
					</EmptyTitle>
					<EmptyDescription>
						{hasFilters ? (
							<Trans>Try a different search or filter.</Trans>
						) : (
							<Trans>
								Share designs and reports. Let your agent handle the feedback.
							</Trans>
						)}
					</EmptyDescription>
				</EmptyHeader>
				{!hasFilters && (
					<Button
						size="sm"
						variant="secondary"
						onClick={onCreate}
						disabled={isCreating}
					>
						<LuPlus className="size-3.5" />
						<Trans>Create with AI</Trans>
					</Button>
				)}
			</Empty>
		);
	}

	return (
		<div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
			{pages.map((page) => (
				<PageCard
					key={page.id}
					page={page}
					isPinned={pinnedPageIds.has(page.id)}
					currentUserId={currentUserId}
					onOpen={onOpen}
					onTogglePin={onTogglePin}
					onSetArchived={onSetArchived}
					onRequestDelete={onRequestDelete}
					onDuplicate={onDuplicate}
				/>
			))}
		</div>
	);
}
