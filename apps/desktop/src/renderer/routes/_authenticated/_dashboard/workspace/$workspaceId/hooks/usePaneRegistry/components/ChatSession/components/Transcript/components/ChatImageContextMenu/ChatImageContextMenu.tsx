import { Trans, useLingui } from "@lingui/react/macro";
import {
	ContextMenu,
	ContextMenuContent,
	ContextMenuItem,
	ContextMenuSeparator,
	ContextMenuTrigger,
} from "@superset/ui/context-menu";
import { toast } from "@superset/ui/sonner";
import { CopyIcon, DownloadIcon, Maximize2Icon } from "lucide-react";
import type { ReactNode } from "react";
import { useCopyImageToClipboard } from "renderer/routes/_authenticated/hooks/useCopyImageToClipboard";
import { useSaveImageToDownloads } from "renderer/routes/_authenticated/hooks/useSaveImageToDownloads";

/**
 * Right-click menu for an image in the transcript. It takes over from the
 * pane's own context menu (Radix skips an outer trigger once an inner one has
 * handled the event), so right-clicking a screenshot offers image actions
 * instead of pane splits. Copy and save stay disabled until the bytes load.
 */
export function ChatImageContextMenu({
	children,
	filename,
	onPreview,
	src,
}: {
	children: ReactNode;
	filename: string;
	onPreview: () => void;
	src: string | null;
}) {
	return (
		<ContextMenu>
			<ContextMenuTrigger asChild>
				<div className="inline-block">{children}</div>
			</ContextMenuTrigger>
			<ContextMenuContent>
				<ChatImageMenuItems
					filename={filename}
					onPreview={onPreview}
					src={src}
				/>
			</ContextMenuContent>
		</ContextMenu>
	);
}

/**
 * Mounted only while the menu is open, so the copy/save hooks (which need the
 * Electron tRPC client) stay out of transcripts rendered without it, such as
 * a stored chat shown while its cloud workspace wakes.
 */
function ChatImageMenuItems({
	filename,
	onPreview,
	src,
}: {
	filename: string;
	onPreview: () => void;
	src: string | null;
}) {
	const { t } = useLingui();
	const copyImage = useCopyImageToClipboard();
	const saveImageToDownloads = useSaveImageToDownloads();

	const handleCopy = async () => {
		if (!src) return;
		try {
			await copyImage(src);
			toast.success(t({ message: "Image copied" }));
		} catch {
			toast.error(t({ message: "Couldn't copy the image" }));
		}
	};

	return (
		<>
			<ContextMenuItem className="gap-2" onSelect={onPreview}>
				<Maximize2Icon className="size-4" />
				<Trans>Open preview</Trans>
			</ContextMenuItem>
			<ContextMenuSeparator />
			<ContextMenuItem
				className="gap-2"
				disabled={!src}
				onSelect={() => void handleCopy()}
			>
				<CopyIcon className="size-4" />
				<Trans>Copy image</Trans>
			</ContextMenuItem>
			<ContextMenuItem
				className="gap-2"
				disabled={!src}
				onSelect={() => {
					if (src) void saveImageToDownloads(src, filename);
				}}
			>
				<DownloadIcon className="size-4" />
				<Trans>Save to Downloads</Trans>
			</ContextMenuItem>
		</>
	);
}
