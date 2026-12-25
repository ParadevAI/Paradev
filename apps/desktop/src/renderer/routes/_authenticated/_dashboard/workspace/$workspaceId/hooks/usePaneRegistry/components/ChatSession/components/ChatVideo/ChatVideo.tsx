import { useLingui } from "@lingui/react/macro";
import { ArrowUpRight, ChevronDown, CirclePlay } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useChatPaneActions } from "../../providers/ChatPaneActionsProvider";
import { workspaceFileReference } from "../../utils/workspaceSource";
import { FileLinkMenu } from "../FileLinkMenu";
import { VideoPlayer } from "./components/VideoPlayer";

export function ChatVideo({
	workspaceId,
	root,
	path,
	source,
	link,
	children,
}: {
	workspaceId: string;
	root: string;
	path: string;
	source: string;
	link?: ReactNode;
	children?: string;
}) {
	const { t } = useLingui();
	const { openLink } = useChatPaneActions();
	const [expanded, setExpanded] = useState(false);
	const Icon = expanded ? ChevronDown : CirclePlay;
	const label = path.split("/").at(-1) ?? path;
	const reference = workspaceFileReference(source);
	const toggle = expanded
		? t({ message: "Collapse" })
		: t({ message: `Play ${label}` });
	const open = t({ message: "Open in tab" });
	return (
		<>
			<span className="inline-flex max-w-full items-center gap-1 rounded-md bg-foreground/[0.06] px-1.5 py-0.5 align-middle">
				<FileLinkMenu reference={reference}>
					<button
						type="button"
						title={toggle}
						aria-label={link ? toggle : undefined}
						aria-expanded={expanded}
						className="inline-flex min-w-0 items-center gap-1.5 rounded p-1 text-left hover:bg-foreground/10 hover:text-link"
						onClick={() => setExpanded(!expanded)}
					>
						<Icon className="size-4 shrink-0" />
						{!link && (
							<span className="wrap-anywhere">
								{children?.replace(/^▶\s*/, "") || label}
							</span>
						)}
					</button>
				</FileLinkMenu>
				{link}
				{!link && openLink && (
					<button
						type="button"
						className="rounded p-1 text-muted-foreground hover:bg-foreground/10 hover:text-foreground"
						aria-label={open}
						title={open}
						onClick={(event) => openLink(reference, event, "pane")}
					>
						<ArrowUpRight className="size-3.5" />
					</button>
				)}
			</span>
			{expanded && (
				<VideoPlayer workspaceId={workspaceId} root={root} path={path} />
			)}
		</>
	);
}
