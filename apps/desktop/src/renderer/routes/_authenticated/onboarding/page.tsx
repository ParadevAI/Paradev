import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { electronTrpc } from "renderer/lib/electron-trpc";
import {
	GitHubCliDialog,
	type GitHubCliDialogStart,
	useGhCliInstall,
	useGhCliInstalling,
} from "renderer/routes/_authenticated/components/GitHubCliDialog";
import { CodingAgentSetupRow } from "./components/CodingAgentSetupRow";
import { GitHubSetupRow } from "./components/GitHubSetupRow";
import { GitSetupRow } from "./components/GitSetupRow";
import { useCommandLineToolsInstall } from "./hooks/useCommandLineToolsInstall";
import { useSetupStepRows } from "./providers/SetupStepRowsProvider";
import { gitDetectionPolling } from "./utils/gitDetectionPolling";
import { SETUP_STEP_AGENTS } from "./utils/setupStepRows";

export const Route = createFileRoute("/_authenticated/onboarding/")({
	component: SetupStepPage,
});

const PREREQ_POLL_MS = 4000;

function SetupStepPage() {
	const rows = useSetupStepRows();
	const gitHubRowRef = useRef<HTMLDivElement>(null);
	const [ghDialogStart, setGhDialogStart] =
		useState<GitHubCliDialogStart | null>(null);

	const { data: gitStatus } = electronTrpc.system.detectGit.useQuery(
		undefined,
		gitDetectionPolling({ reportedAt: null, intervalMs: PREREQ_POLL_MS }),
	);
	// Polls even while the window is unfocused, so a gh installed or signed in
	// from a terminal shows up without switching back to the app.
	const { data: ghStatus } = electronTrpc.system.detectGhCli.useQuery(
		undefined,
		{
			enabled: rows.gitHub,
			refetchInterval: (query) =>
				query.state.data?.installed && query.state.data.authenticated
					? false
					: PREREQ_POLL_MS,
			refetchIntervalInBackground: true,
		},
	);
	const gitInstall = useCommandLineToolsInstall(
		gitStatus?.installerRunning ?? false,
	);

	// gh signed in before git worked has no git credential helper yet.
	const setUpGhGitCredentials =
		electronTrpc.system.setUpGhGitCredentials.useMutation();
	const gitWasMissing = useRef(false);
	useEffect(() => {
		if (gitStatus?.installed === false) gitWasMissing.current = true;
		if (gitStatus?.installed && gitWasMissing.current) {
			gitWasMissing.current = false;
			setUpGhGitCredentials.mutate();
		}
	}, [gitStatus?.installed, setUpGhGitCredentials.mutate]);

	const ghInstalling = useGhCliInstalling();
	const ghInstall = useGhCliInstall(() => setGhDialogStart("install"), {
		enabled: rows.gitHub,
	});

	return (
		<div className="flex flex-col gap-3">
			{rows.git && <GitSetupRow git={gitStatus} install={gitInstall} />}
			{rows.gitHub && (
				<GitHubSetupRow
					ref={gitHubRowRef}
					gh={ghStatus}
					installing={ghInstalling}
					onInstall={ghInstall.install}
					installPending={ghInstall.pending}
					onSignIn={() => setGhDialogStart("auth")}
				/>
			)}
			{SETUP_STEP_AGENTS.map((agent) =>
				rows[agent] ? <CodingAgentSetupRow key={agent} agent={agent} /> : null,
			)}
			<GitHubCliDialog
				open={ghDialogStart !== null}
				startWith={ghDialogStart ?? "auth"}
				fallbackFocusRef={gitHubRowRef}
				onOpenChange={(open) => {
					if (!open) setGhDialogStart(null);
				}}
			/>
		</div>
	);
}
