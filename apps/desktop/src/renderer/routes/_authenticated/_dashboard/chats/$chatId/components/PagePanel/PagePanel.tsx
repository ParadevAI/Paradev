import { Trans, useLingui } from "@lingui/react/macro";
import { Tooltip, TooltipContent, TooltipTrigger } from "@superset/ui/tooltip";
import { useNavigate } from "@tanstack/react-router";
import { LuMaximize2 } from "react-icons/lu";
import { PageViewer } from "renderer/routes/_authenticated/_dashboard/components/PageViewer";

const ACTION =
	"flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-fill-hover hover:text-foreground";
const ignore = () => {};

interface PagePanelProps {
	slug: string;
	/** Undefined until the page loads. */
	title: string | undefined;
	onTitle: (title: string) => void;
}

/** A page beside the thread: read it without leaving the conversation, or open it whole. */
export function PagePanel({ slug, title, onTitle }: PagePanelProps) {
	const { t } = useLingui();
	const navigate = useNavigate();
	return (
		<aside className="flex h-full flex-col">
			<div className="flex h-12 shrink-0 items-center gap-1 pr-3 pl-4">
				<h2 className="min-w-0 flex-1 truncate font-medium text-sm">
					{title ?? <Trans>Page</Trans>}
				</h2>
				<Tooltip delayDuration={500}>
					<TooltipTrigger asChild>
						<button
							type="button"
							aria-label={t({ message: "Open page" })}
							onClick={() =>
								void navigate({ to: "/pages/$slug", params: { slug } })
							}
							className={ACTION}
						>
							<LuMaximize2 className="size-3.5" />
						</button>
					</TooltipTrigger>
					<TooltipContent side="bottom">
						<Trans>Open page</Trans>
					</TooltipContent>
				</Tooltip>
			</div>
			<div className="relative min-h-0 flex-1">
				<PageViewer
					key={slug}
					slug={slug}
					commentsEnabled={false}
					onCommentsEnabledChange={ignore}
					onResolved={(page) => {
						if (page.title && page.title !== title) onTitle(page.title);
					}}
				/>
			</div>
		</aside>
	);
}
