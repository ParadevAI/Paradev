import { useLayoutEffect, useRef, useState } from "react";
import type { CloudPullRequest } from "renderer/routes/_authenticated/_dashboard/hooks/useCloudPullRequests";
import { CloudWorkspacePullRequestsBadge } from "../CloudWorkspacePullRequestsBadge";
import { CloudWorkspaceReposBadge } from "../CloudWorkspaceReposBadge";
import { CloudWorkspaceRowOverflowChip } from "../CloudWorkspaceRowOverflowChip";
import { type ChipLayout, pickChipLayout } from "./utils/pickChipLayout";

interface CloudWorkspaceRowChipsProps {
	repos: string[];
	pullRequests: CloudPullRequest[];
	onOpenRepo: (fullName: string) => void;
	onOpenPullRequest: (url: string) => void;
	/** Width of the row kept for the workspace name, the gap after it, and what comes before it. */
	reservedWidth: number;
}

const MEASURED = [
	"repoFull",
	"repoCompact",
	"pullRequest",
	"moreForPullRequests",
	"moreForAll",
] as const;

export function CloudWorkspaceRowChips({
	repos,
	pullRequests,
	onOpenRepo,
	onOpenPullRequest,
	reservedWidth,
}: CloudWorkspaceRowChipsProps) {
	const groupRef = useRef<HTMLSpanElement>(null);
	const measureRef = useRef<HTMLSpanElement>(null);
	const [layout, setLayout] = useState<ChipLayout>("full");

	useLayoutEffect(() => {
		const row = groupRef.current?.parentElement;
		const measure = measureRef.current;
		if (!row || !measure) return;
		const update = () => {
			const width = (key: (typeof MEASURED)[number]) =>
				measure.querySelector<HTMLElement>(`[data-measure="${key}"] > *`)
					?.offsetWidth ?? 0;
			setLayout(
				pickChipLayout(row.clientWidth - reservedWidth, {
					repoFull: width("repoFull"),
					repoCompact: width("repoCompact"),
					pullRequest: width("pullRequest"),
					moreForPullRequests: width("moreForPullRequests"),
					moreForAll: width("moreForAll"),
				}),
			);
		};
		update();
		const observer = new ResizeObserver(update);
		observer.observe(row);
		for (const slot of measure.children) observer.observe(slot);
		return () => observer.disconnect();
	}, [reservedWidth]);

	const repoBadge = (compact: boolean, bare = false) => (
		<CloudWorkspaceReposBadge
			repos={repos}
			onOpenRepo={onOpenRepo}
			compact={compact}
			bare={bare}
		/>
	);
	const pullRequestBadge = (bare = false) => (
		<CloudWorkspacePullRequestsBadge
			pullRequests={pullRequests}
			onOpenPullRequest={onOpenPullRequest}
			bare={bare}
		/>
	);
	const more = (hiddenRepos: string[], bare = false) => (
		<CloudWorkspaceRowOverflowChip
			repos={hiddenRepos}
			pullRequests={pullRequests}
			onOpenRepo={onOpenRepo}
			onOpenPullRequest={onOpenPullRequest}
			bare={bare}
		/>
	);

	return (
		<span ref={groupRef} className="relative flex shrink-0 items-center gap-2">
			{layout === "full" && repoBadge(false)}
			{(layout === "compact" || layout === "repo-and-more") && repoBadge(true)}
			{(layout === "full" || layout === "compact") && pullRequestBadge()}
			{layout === "repo-and-more" && more([])}
			{layout === "more" && more(repos)}
			<span className="pointer-events-none absolute size-0 overflow-hidden">
				<span
					ref={measureRef}
					aria-hidden
					inert
					className="invisible flex w-max"
				>
					<span data-measure="repoFull">{repoBadge(false, true)}</span>
					<span data-measure="repoCompact">{repoBadge(true, true)}</span>
					<span data-measure="pullRequest">{pullRequestBadge(true)}</span>
					<span data-measure="moreForPullRequests">{more([], true)}</span>
					<span data-measure="moreForAll">{more(repos, true)}</span>
				</span>
			</span>
		</span>
	);
}
