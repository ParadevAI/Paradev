import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { cn } from "@superset/ui/utils";
import type { AccessibleV2Workspace } from "../../hooks/useAccessibleWorkspaces";

interface WorkspaceDiffStatsProps {
	workspace: Pick<AccessibleV2Workspace, "diffStats">;
	className: string;
}

/** 181909 → "181.9k" — keeps outlier churn from blowing out the stats slot. */
function formatCount(count: number): string {
	if (count < 10_000) return String(count);
	return `${(count / 1000).toFixed(1).replace(/\.0$/, "")}k`;
}

export function WorkspaceDiffStats({
	workspace,
	className,
}: WorkspaceDiffStatsProps) {
	const { t } = useLingui();
	if (
		!workspace.diffStats ||
		(workspace.diffStats.additions <= 0 && workspace.diffStats.deletions <= 0)
	) {
		return null;
	}
	return (
		<span
			className={cn("font-mono", className)}
			title={t({
				message: plural(workspace.diffStats.fileCount, {
					one: "# changed file",
					other: "# changed files",
				}),
			})}
		>
			<span className="text-emerald-600/80 dark:text-emerald-400/70">
				+{formatCount(workspace.diffStats.additions)}
			</span>
			<span className="text-red-600/80 dark:text-red-400/70">
				−{formatCount(workspace.diffStats.deletions)}
			</span>
		</span>
	);
}
