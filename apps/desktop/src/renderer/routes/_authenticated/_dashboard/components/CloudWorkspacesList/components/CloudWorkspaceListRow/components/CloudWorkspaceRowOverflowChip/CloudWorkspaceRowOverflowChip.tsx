import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import {
	HoverCard,
	HoverCardContent,
	HoverCardTrigger,
} from "@superset/ui/hover-card";
import { CloudPullRequestRow } from "renderer/routes/_authenticated/_dashboard/components/CloudPullRequestRow";
import { CloudRepositoryRow } from "renderer/routes/_authenticated/_dashboard/components/CloudRepositoryRow";
import { CloudSection } from "renderer/routes/_authenticated/_dashboard/components/CloudSection";
import type { CloudPullRequest } from "renderer/routes/_authenticated/_dashboard/hooks/useCloudPullRequests";
import { CloudWorkspaceRowChip } from "../CloudWorkspaceRowChip";

interface CloudWorkspaceRowOverflowChipProps {
	repos: string[];
	pullRequests: CloudPullRequest[];
	onOpenRepo: (fullName: string) => void;
	onOpenPullRequest: (url: string) => void;
}

export function CloudWorkspaceRowOverflowChip({
	repos,
	pullRequests,
	onOpenRepo,
	onOpenPullRequest,
}: CloudWorkspaceRowOverflowChipProps) {
	const { t } = useLingui();
	const count = repos.length + pullRequests.length;
	if (count === 0) return null;
	return (
		<HoverCard openDelay={150} closeDelay={100}>
			<HoverCardTrigger asChild>
				<CloudWorkspaceRowChip
					aria-label={t({
						message: plural(count, {
							one: "# more item",
							other: "# more items",
						}),
					})}
					onClick={(event) => event.stopPropagation()}
				>
					+{count}
				</CloudWorkspaceRowChip>
			</HoverCardTrigger>
			<HoverCardContent
				align="end"
				className="w-80 space-y-2 p-1 pt-2"
				onClick={(event) => event.stopPropagation()}
			>
				{repos.length > 0 && (
					<CloudSection title={<Trans>Repositories</Trans>}>
						{repos.map((fullName) => (
							<CloudRepositoryRow
								key={fullName}
								fullName={fullName}
								onOpen={() => onOpenRepo(fullName)}
							/>
						))}
					</CloudSection>
				)}
				{pullRequests.length > 0 && (
					<CloudSection title={<Trans>Pull requests</Trans>} scrollable>
						{pullRequests.map((pullRequest) => (
							<CloudPullRequestRow
								key={pullRequest.url}
								pullRequest={pullRequest}
								onOpen={() => onOpenPullRequest(pullRequest.url)}
							/>
						))}
					</CloudSection>
				)}
			</HoverCardContent>
		</HoverCard>
	);
}
