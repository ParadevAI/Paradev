import { useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { isMissingProcedureError } from "@superset/shared/missing-procedure-error";
import { useNavigate } from "@tanstack/react-router";
import type { SkippedMoveChat } from "renderer/routes/_authenticated/_dashboard/utils/groupMoveChats";
import { useMoveWorkspaceToCloud } from "../../../../hooks/useMoveWorkspaceToCloud";
import { useMoveWorkspaceToComputer } from "../../../../hooks/useMoveWorkspaceToComputer";
import type { MovableWorkspace } from "../../../../hooks/useWorkspaceMoveDirections";
import type { TerminalHandoff } from "../../../../utils/handOffTerminals";
import {
	startWorkspaceMoveProgress,
	type WorkspaceMoveProgressHandle,
} from "../../../../utils/startWorkspaceMoveProgress";
import { navigateToWorkspace } from "../../../../utils/workspace-navigation";

type MoveResult = {
	toWorkspaceId: string;
	stayed: SkippedMoveChat[];
	terminalHandoff: Promise<TerminalHandoff>;
	movingTerminals: boolean;
};

export function useStartWorkspaceMove(workspace: MovableWorkspace) {
	const { t } = useLingui();
	const navigate = useNavigate();
	const moveWorkspaceToCloud = useMoveWorkspaceToCloud(workspace);
	const moveWorkspaceToComputer = useMoveWorkspaceToComputer(workspace);

	const follow = (
		progress: WorkspaceMoveProgressHandle,
		{ toWorkspaceId, stayed, terminalHandoff, movingTerminals }: MoveResult,
	) =>
		progress.follow(toWorkspaceId, {
			stayed,
			open: () => void navigateToWorkspace(toWorkspaceId, navigate),
			openOriginal: () => void navigateToWorkspace(workspace.id, navigate),
			terminals: terminalHandoff,
			terminalsPending: movingTerminals,
		});

	const failWith =
		(
			progress: WorkspaceMoveProgressHandle,
			updateHint: string,
			stopAndMove: () => void,
		) =>
		(error: unknown) => {
			if (
				error instanceof Error &&
				"data" in error &&
				(error.data as { code?: string } | undefined)?.code ===
					"PRECONDITION_FAILED" &&
				/wait for the agent to finish/i.test(error.message)
			) {
				progress.fail(
					t({ message: "An agent is still working." }),
					stopAndMove,
				);
				return;
			}
			progress.fail(
				isMissingProcedureError(error)
					? updateHint
					: errorMessage(error, t({ message: "Unknown error" })),
			);
		};

	const toCloud = (environment: {
		id: string;
		repositoryFullName: string | null;
	}) => {
		const start = (stopIfBusy = false) => {
			const progress = startWorkspaceMoveProgress({
				name: workspace.name,
				destination: t({ message: "the cloud" }),
				toCloud: true,
				sourceWorkspaceId: workspace.id,
				retry: () => start(),
			});
			void moveWorkspaceToCloud({
				environment,
				stopIfBusy,
				onStage: (stage) =>
					progress.setStage(stage === "saving" ? "saving" : "creating"),
				onBegun: progress.begun,
				signal: progress.signal,
			})
				.then((result) => follow(progress, result))
				.catch(
					failWith(
						progress,
						t({
							message: "Update the host service on this device and try again.",
						}),
						() => start(true),
					),
				);
		};
		start();
	};

	const toComputer = (destination: { hostId: string; name: string | null }) => {
		const start = (stopIfBusy = false) => {
			const progress = startWorkspaceMoveProgress({
				name: workspace.name,
				destination: destination.name ?? t({ message: "this device" }),
				toCloud: false,
				sourceWorkspaceId: workspace.id,
				retry: () => start(),
			});
			void moveWorkspaceToComputer({
				destination,
				stopIfBusy,
				onStage: progress.setStage,
				onBegun: progress.begun,
				signal: progress.signal,
			})
				.then((result) => follow(progress, result))
				.catch(
					failWith(
						progress,
						t({
							message:
								"Update the host service on both computers and try again.",
						}),
						() => start(true),
					),
				);
		};
		start();
	};

	return { toCloud, toComputer };
}
