import { useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { Button } from "@superset/ui/button";
import { toast } from "@superset/ui/sonner";
import { useNavigate } from "@tanstack/react-router";
import { useRef } from "react";
import type { CloudWorkspaceRow } from "renderer/hooks/useCloudWorkspaces";
import { useCreateCloudWorkspace } from "renderer/routes/_authenticated/hooks/useCreateCloudWorkspace";
import { CloudUsageBanner } from "../CloudUsageBanner";

export function CloudWorkspaceFilesGoneBanner({
	row,
}: {
	row: Pick<
		CloudWorkspaceRow,
		"organizationId" | "environmentId" | "name" | "branch"
	>;
}) {
	const { t } = useLingui();
	const navigate = useNavigate();
	const { create, isPending } = useCreateCloudWorkspace();
	const starting = useRef(false);
	const { branch } = row;
	const startFresh = () => {
		if (starting.current) return;
		starting.current = true;
		create({
			organizationId: row.organizationId,
			environmentId: row.environmentId,
			name: row.name,
			branch,
		})
			.then(
				(created) =>
					navigate({
						to: "/workspace/$workspaceId",
						params: { workspaceId: created.id },
					}),
				(error: unknown) => toast.error(errorMessage(error)),
			)
			.finally(() => {
				starting.current = false;
			});
	};
	return (
		<CloudUsageBanner
			tone="destructive"
			message={t({
				message:
					"This workspace's files could not be kept, so it can't start again.",
			})}
			actions={
				<Button
					size="sm"
					variant="ghost"
					disabled={isPending}
					onClick={startFresh}
				>
					{t({ message: `Start a new workspace from ${branch}` })}
				</Button>
			}
		/>
	);
}
