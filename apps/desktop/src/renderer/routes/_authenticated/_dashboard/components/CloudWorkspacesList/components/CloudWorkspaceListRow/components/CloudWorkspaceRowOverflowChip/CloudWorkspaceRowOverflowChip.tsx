import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import { Popover, PopoverContent, PopoverTrigger } from "@superset/ui/popover";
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
	/** Only the chip, with no card: for measuring its width. */
	bare?: boolean;
}

export function CloudWorkspaceRowOverflowChip({
	repos,
	pullRequests,
	onOpenRepo,
	onOpenPullRequest,
	bare = false,
}: CloudWorkspaceRowOverflowChipProps) {
	const { t } = useLingui();
	const count = repos.length + pullRequests.length;
	if (count === 0) return null;
	const chip = (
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
	);
	if (bare) return chip;
	return (
		<Popover>
			<PopoverTrigger asChild>{chip}</PopoverTrigger>
			<PopoverContent
				align="end"
				className="w-80 space-y-2 p-1 pt-2"
				onClick={(event) => event.stopPropagation()}
			>
				{repos.length > 0 && (
					<CloudSection title={<Trans>Repositories</Trans>} scrollable>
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
			</PopoverContent>
		</Popover>
	);
}
