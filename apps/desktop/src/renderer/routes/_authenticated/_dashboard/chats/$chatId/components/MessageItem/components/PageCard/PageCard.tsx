import { Trans } from "@lingui/react/macro";
import { useNavigate } from "@tanstack/react-router";
import { LuFileText } from "react-icons/lu";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { usePreview } from "../../../../providers/WorkspacePreviewProvider";
import { THREAD_CARD } from "../../constants";

interface PageCardProps {
	slug: string;
	href: string;
	/** The words the link was written with, shown until the page's own title is read. */
	label: string | null;
}

/** A page a Dev shared, as a card under its message: the page's title. Opens the page beside the thread. */
export function PageCard({ slug, href, label }: PageCardProps) {
	const navigate = useNavigate();
	const preview = usePreview();
	const { data } = cloudTrpc.page.preview.useQuery(
		{ slug },
		{ staleTime: 60_000, refetchOnWindowFocus: false },
	);
	const page = data?.status === "readable" ? data.preview : null;
	return (
		<a
			href={href}
			onClick={(event) => {
				event.preventDefault();
				if (preview) preview.openPage(slug);
				else void navigate({ to: "/pages/$slug", params: { slug } });
			}}
			className={`${THREAD_CARD} flex w-full items-center gap-3 rounded-[18px] px-3.5 py-2.5 text-foreground no-underline`}
		>
			<span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-background/70">
				<LuFileText className="size-4 text-muted-foreground" />
			</span>
			<span className="flex min-w-0 flex-1 flex-col">
				<span className="truncate font-medium text-sm leading-5">
					{page?.title ?? label ?? slug}
				</span>
				<span className="truncate text-muted-foreground text-xs leading-4">
					{page?.description || <Trans>Page</Trans>}
				</span>
			</span>
		</a>
	);
}
