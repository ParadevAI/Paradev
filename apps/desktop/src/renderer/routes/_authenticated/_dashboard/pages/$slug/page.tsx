import { createFileRoute } from "@tanstack/react-router";
import { isTrueSearchParam } from "renderer/routes/_authenticated/_dashboard/utils/isTrueSearchParam";
import { PageDetailView } from "./components/PageDetailView";

export const Route = createFileRoute("/_authenticated/_dashboard/pages/$slug/")(
	{
		component: PageDetailPage,
		validateSearch: (
			search: Record<string, unknown>,
		): { comments?: boolean; thread?: string } => ({
			comments: isTrueSearchParam(search.comments) || undefined,
			thread: typeof search.thread === "string" ? search.thread : undefined,
		}),
	},
);

function PageDetailPage() {
	const { slug } = Route.useParams();
	const { comments, thread } = Route.useSearch();

	return (
		<PageDetailView
			key={slug}
			slug={slug}
			initialThreadId={thread ?? null}
			initialPanelOpen={Boolean(comments) || thread !== undefined}
		/>
	);
}
