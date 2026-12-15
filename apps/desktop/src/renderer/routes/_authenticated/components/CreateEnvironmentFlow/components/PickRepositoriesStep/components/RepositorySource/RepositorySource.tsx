import { Plural, Trans, useLingui } from "@lingui/react/macro";
import { SpinningIcon } from "@superset/ui/atoms/SpinningIcon";
import { cn } from "@superset/ui/utils";
import { FaGithub } from "react-icons/fa";
import { HiOutlineArrowTopRightOnSquare } from "react-icons/hi2";
import { LuRefreshCw } from "react-icons/lu";
import { githubAppSettingsUrl } from "renderer/lib/github/githubAppSettingsUrl";
import type { GitHubInstallationOption } from "../../types";

interface RepositorySourceProps {
	installation: GitHubInstallationOption;
	/** Null while the list loads. */
	count: number | null;
	isRefreshing: boolean;
	onRefresh: () => void;
}

export function RepositorySource({
	installation,
	count,
	isRefreshing,
	onRefresh,
}: RepositorySourceProps) {
	const { t } = useLingui();
	const owner = installation.accountLogin;
	const isShort = count !== null && count <= 1;

	return (
		<div
			className={cn(
				"flex items-start gap-2 text-xs",
				isShort
					? "rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2"
					: "text-muted-foreground",
			)}
		>
			<FaGithub className="mt-px size-3.5 shrink-0" />
			<span className="min-w-0 flex-1">
				{count === null ? null : count === 0 ? (
					<Trans>
						The Paradev GitHub app cannot see any repositories in <b>{owner}</b>
						.
					</Trans>
				) : count === 1 ? (
					<Trans>
						The Paradev GitHub app can see only 1 repository in <b>{owner}</b>.
					</Trans>
				) : (
					<Plural
						value={count}
						one={`# repository from ${owner}`}
						other={`# repositories from ${owner}`}
					/>
				)}
			</span>
			<button
				className="inline-flex shrink-0 items-center gap-1 font-medium text-foreground underline-offset-2 hover:underline"
				onClick={() =>
					window.open(githubAppSettingsUrl(installation), "_blank")
				}
				type="button"
			>
				<Trans>Add repositories</Trans>
				<HiOutlineArrowTopRightOnSquare className="size-3" />
			</button>
			<button
				aria-label={t({ message: "Refresh repositories" })}
				className="mt-0.5 shrink-0 text-muted-foreground hover:text-foreground"
				disabled={isRefreshing}
				onClick={onRefresh}
				title={t({ message: "Refresh repositories" })}
				type="button"
			>
				<SpinningIcon
					icon={LuRefreshCw}
					className={isRefreshing ? "size-3 animate-spin" : "size-3"}
				/>
			</button>
		</div>
	);
}
