import { useLingui } from "@lingui/react/macro";
import { ArrowUpRight, ChevronDown, CirclePlay } from "lucide-react";
import { type ReactNode, useState } from "react";
import { ChatLinkProvider } from "../../providers/ChatLinkProvider";
import { useChatPaneActions } from "../../providers/ChatPaneActionsProvider";
import { FileLinkMenu } from "../FileLinkMenu";
import { VideoPlayer } from "./components/VideoPlayer";

export function ChatVideo({
	workspaceId,
	root,
	path,
	source,
	children,
}: {
	workspaceId: string;
	root: string;
	path: string;
	source: string;
	children: ReactNode;
}) {
	const { t } = useLingui();
	const { openLink } = useChatPaneActions();
	const [expanded, setExpanded] = useState(false);
	const Icon = expanded ? ChevronDown : CirclePlay;
	const label = path.split("/").at(-1) ?? path;
	const open = t({ message: "Open in tab" });
	return (
		<>
			<span className="inline-flex max-w-full items-center gap-1 rounded-md bg-foreground/[0.06] px-1.5 py-0.5 align-middle">
				<FileLinkMenu reference={source}>
					<button
						type="button"
						data-source-text={source}
						title={path}
						aria-expanded={expanded}
						className="inline-flex min-w-0 items-center gap-1.5 text-left hover:text-link"
						onClick={(event) => {
							if (event.metaKey || event.ctrlKey || event.shiftKey) {
								openLink?.(source, event);
								return;
							}
							setExpanded(!expanded);
						}}
					>
						<Icon className="size-4 shrink-0" />
						<span className="wrap-anywhere">
							<ChatLinkProvider>
								{typeof children === "string"
									? children.replace(/^▶\s*/, "") || label
									: (children ?? label)}
							</ChatLinkProvider>
						</span>
					</button>
				</FileLinkMenu>
				{openLink && (
					<button
						type="button"
						className="rounded p-1 text-muted-foreground hover:bg-foreground/10 hover:text-foreground"
						aria-label={open}
						title={open}
						onClick={(event) => openLink(source, event, "pane")}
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
