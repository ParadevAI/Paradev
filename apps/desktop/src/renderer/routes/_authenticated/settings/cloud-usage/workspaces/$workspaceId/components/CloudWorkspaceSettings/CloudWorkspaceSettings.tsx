import { Trans } from "@lingui/react/macro";
import { FEATURE_FLAGS } from "@superset/shared/constants";
import {
	CloudWorkspacePage,
	cloudUsageQueries,
	type WorkspacePaging,
} from "@superset/ui/cloud-usage-page";
import { PageLink } from "@superset/ui/page-link";
import { Link, useNavigate } from "@tanstack/react-router";
import { useFeatureFlagEnabled } from "posthog-js/react";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { CloudUsageLink } from "../../../../components/CloudUsageLink";
import { useCloudUsagePeriod } from "../../../../hooks/useCloudUsagePeriod";
import { cloudUsageRoute } from "../../../../utils/cloudUsageRoute";

interface CloudWorkspaceSettingsProps {
	workspaceId: string;
	periodId: string | undefined;
	paging: WorkspacePaging;
}

export function CloudWorkspaceSettings({
	workspaceId,
	periodId,
	paging,
}: CloudWorkspaceSettingsProps) {
	const canOpen =
		useFeatureFlagEnabled(FEATURE_FLAGS.CLOUD_WORKSPACES) === true;
	const navigate = useNavigate();
	const { periods, period, range } = useCloudUsagePeriod(periodId);
	const queries = cloudUsageQueries({
		range,
		periodsLoaded: periods.isSuccess,
		isAdmin: false,
		workspaceId,
		filters: { rows: paging.rows },
	});
	const workspace = cloudTrpc.cloud.usage.query.useQuery(
		queries.workspace.input,
		{
			enabled: queries.workspace.enabled,
		},
	);
	const allTime = cloudTrpc.cloud.usage.query.useQuery(
		queries.workspaceAllTime.input,
		{ enabled: queries.workspaceAllTime.enabled },
	);
	const boots = cloudTrpc.cloud.boots.list.useInfiniteQuery(
		queries.boots.input,
		{
			getNextPageParam: (page) => page.nextCursor,
			enabled: queries.boots.enabled,
		},
	);

	return (
		<CloudWorkspacePage
			Link={CloudUsageLink}
			periods={periods}
			period={period}
			workspaceId={workspaceId}
			navigate={(to) => navigate({ ...cloudUsageRoute(to), replace: true })}
			workspace={workspace}
			allTime={allTime}
			boots={boots}
			paging={paging}
			openWorkspace={
				canOpen
					? (id) => (
							<PageLink>
								<Link
									to="/cloud-workspaces/$workspaceId"
									params={{ workspaceId: id }}
								>
									<Trans>Workspace</Trans>
								</Link>
							</PageLink>
						)
					: undefined
			}
		/>
	);
}
