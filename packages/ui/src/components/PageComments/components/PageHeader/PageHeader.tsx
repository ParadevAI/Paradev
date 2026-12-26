"use client";

import { type ReactNode, useState } from "react";
import { cn } from "../../../../lib/utils";
import { DeletePageDialog } from "./components/DeletePageDialog";
import { PageRefreshButton } from "./components/PageRefreshButton";
import { PageShareButton } from "./components/PageShareButton";
import { PageTitleMenu } from "./components/PageTitleMenu";
import { PageVersionBanner } from "./components/PageVersionBanner";
import { RenamePageDialog } from "./components/RenamePageDialog";
import type {
	PageHeaderActions,
	PageHeaderPage,
	PageHeaderVersion,
} from "./types";

interface PageHeaderProps extends PageHeaderActions {
	page: PageHeaderPage;
	versions: PageHeaderVersion[];
	currentUserId: string | undefined;
	leading?: ReactNode;
	trailing?: ReactNode;
	className?: string;
	/** The empty space between the title and the actions, e.g. a window-drag region. */
	fillerClassName?: string;
	refreshing?: boolean;
	now?: Date;
}

export function PageHeader({
	page,
	versions,
	currentUserId,
	leading,
	trailing,
	className,
	fillerClassName,
	refreshing,
	now,
	onSetVisibility,
	onSetSharedVersion,
	onDelete,
	onDuplicate,
	onRename,
	onRefresh,
	onPreviewVersion,
	previewVersion = null,
	sharing,
}: PageHeaderProps) {
	const [menuOpen, setMenuOpen] = useState(false);
	const [shareOpen, setShareOpen] = useState(false);
	const [deleteOpen, setDeleteOpen] = useState(false);
	const [renameOpen, setRenameOpen] = useState(false);

	const isOwner =
		currentUserId !== undefined && currentUserId === page.createdByUserId;
	const editable = page.canEdit ?? isOwner;

	return (
		<>
			<div
				className={cn(
					"flex h-11 shrink-0 items-center gap-2 border-b px-2",
					className,
				)}
			>
				{leading}
				<div className="flex min-w-0 items-center">
					<PageTitleMenu
						page={page}
						versions={versions}
						editable={editable}
						isOwner={isOwner}
						open={menuOpen}
						onOpenChange={setMenuOpen}
						onShare={() => {
							setMenuOpen(false);
							setShareOpen(true);
						}}
						onDelete={() => {
							setMenuOpen(false);
							setDeleteOpen(true);
						}}
						onDuplicate={onDuplicate}
						onRename={() => setRenameOpen(true)}
						onPreviewVersion={onPreviewVersion}
						now={now}
					/>
					{!isOwner && page.owner ? (
						<span className="ml-2 min-w-0 truncate text-muted-foreground text-xs">
							{page.owner.name}
						</span>
					) : null}
				</div>

				<div className={cn("h-full min-w-0 flex-1", fillerClassName)} />
				<div className="flex shrink-0 items-center gap-1">
					{trailing}
					<PageRefreshButton onRefresh={onRefresh} refreshing={refreshing} />
					<PageShareButton
						page={page}
						versions={versions}
						editable={editable}
						open={shareOpen}
						onOpenChange={setShareOpen}
						onSetVisibility={onSetVisibility}
						onSetSharedVersion={onSetSharedVersion}
						currentUserId={currentUserId}
						sharing={sharing}
						now={now}
					/>
				</div>

				<DeletePageDialog
					open={deleteOpen}
					onOpenChange={setDeleteOpen}
					title={page.title}
					versionCount={versions.length}
					onConfirm={onDelete}
				/>

				<RenamePageDialog
					open={renameOpen}
					onOpenChange={setRenameOpen}
					title={page.title}
					onRename={onRename}
				/>
			</div>

			{previewVersion !== null ? (
				<PageVersionBanner
					version={previewVersion}
					onExit={() => onPreviewVersion(null)}
				/>
			) : null}
		</>
	);
}
