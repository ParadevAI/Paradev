import { plural } from "@lingui/core/macro";
import { Trans, useLingui } from "@lingui/react/macro";
import {
	HoverCard,
	HoverCardContent,
	HoverCardTrigger,
} from "@superset/ui/hover-card";
import { resolveProjectIconUrl } from "renderer/hooks/host-projects/resolveProjectIconUrl";
import { CloudRepositoryRow } from "renderer/routes/_authenticated/_dashboard/components/CloudRepositoryRow";
import { CloudSection } from "renderer/routes/_authenticated/_dashboard/components/CloudSection";
import { ProjectThumbnail } from "renderer/routes/_authenticated/components/ProjectThumbnail";
import { CloudWorkspaceRowChip } from "../CloudWorkspaceRowChip";

interface CloudWorkspaceReposBadgeProps {
	repos: string[];
	onOpenRepo: (fullName: string) => void;
	compact?: boolean;
	/** Only the chip, with no card: for measuring its width. */
	bare?: boolean;
}

export function CloudWorkspaceReposBadge({
	repos,
	onOpenRepo,
	compact = false,
	bare = false,
}: CloudWorkspaceReposBadgeProps) {
	const { t } = useLingui();
	const [first] = repos;
	if (!first) return null;
	const [owner, name] = first.includes("/") ? first.split("/") : [null, first];
	const others = repos.length - 1;
	const label =
		others > 0
			? t({
					message: plural(others, {
						one: `${first} and # more repository`,
						other: `${first} and # more repositories`,
					}),
				})
			: first;
	const chip = (
		<CloudWorkspaceRowChip
			aria-label={label}
			onClick={(event) => {
				event.stopPropagation();
				if (repos.length === 1) onOpenRepo(first);
			}}
		>
			{compact ? (
				<ProjectThumbnail
					projectName={name ?? first}
					iconUrl={resolveProjectIconUrl({ icon: null, repoOwner: owner })}
					className="size-3 rounded-[3px] border-0 text-[8px]"
				/>
			) : (
				<>
					{owner && (
						<img
							src={
								resolveProjectIconUrl({ icon: null, repoOwner: owner }) ??
								undefined
							}
							alt=""
							className="size-3 rounded-[3px]"
						/>
					)}
					{name ?? first}
				</>
			)}
			{others > 0 && (
				<span className="text-muted-foreground/70">+{others}</span>
			)}
		</CloudWorkspaceRowChip>
	);
	if (bare) return chip;
	return (
		<HoverCard openDelay={150} closeDelay={100}>
			<HoverCardTrigger asChild>{chip}</HoverCardTrigger>
			<HoverCardContent
				align="start"
				className="w-72 p-1 pt-2"
				onClick={(event) => event.stopPropagation()}
			>
				<CloudSection title={<Trans>Repositories</Trans>} scrollable>
					{repos.map((fullName) => (
						<CloudRepositoryRow
							key={fullName}
							fullName={fullName}
							onOpen={() => onOpenRepo(fullName)}
						/>
					))}
				</CloudSection>
			</HoverCardContent>
		</HoverCard>
	);
}
