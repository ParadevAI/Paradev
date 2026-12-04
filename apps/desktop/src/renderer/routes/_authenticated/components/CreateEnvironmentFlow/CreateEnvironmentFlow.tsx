import { useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { isCloudUsageRefusal } from "@superset/shared/billing";
import { Dialog, DialogContent } from "@superset/ui/dialog";
import { toast } from "@superset/ui/sonner";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { env } from "renderer/env.renderer";
import { ChoosePrimaryStep } from "renderer/routes/_authenticated/components/ChoosePrimaryStep";
import { ConnectGitHubStep } from "renderer/routes/_authenticated/components/ConnectGitHubStep";
import { PickRepositoriesStep } from "renderer/routes/_authenticated/components/PickRepositoriesStep";
import {
	type EnvironmentProject,
	type PickedRepository,
	useCreateEnvironment,
} from "renderer/routes/_authenticated/hooks/useCreateEnvironment";
import { useGitHubConnection } from "renderer/routes/_authenticated/hooks/useGitHubConnection";
import { environmentSetupAgentPrompt } from "renderer/routes/_authenticated/utils/environmentSetupPrompt";
import { openGitHubIntegration } from "renderer/routes/_authenticated/utils/openGitHubIntegration";
import { useStartSetupAgent } from "./hooks/useStartSetupAgent";

interface CreateEnvironmentFlowProps {
	organizationId: string;
	/** Linked to the new environment when it opens on the project's repository. */
	project?: EnvironmentProject | null;
	open: boolean;
	onOpenChange: (open: boolean) => void;
	onStarted?: () => void;
	agent?: string;
	setupPrompt?: (environmentUrl: string) => string;
}

export function CreateEnvironmentFlow({
	organizationId,
	project,
	open,
	onOpenChange,
	onStarted,
	agent,
	setupPrompt = environmentSetupAgentPrompt,
}: CreateEnvironmentFlowProps) {
	const { t } = useLingui();
	const github = useGitHubConnection(organizationId, open);
	const { create, isCreating, reachedLimit } = useCreateEnvironment({
		organizationId,
		project,
		enabled: open,
	});
	const navigate = useNavigate();
	const [skippedAccount, setSkippedAccount] = useState(false);
	// Set once several repositories are picked: the step that asks for the primary.
	const [picked, setPicked] = useState<ReadonlyArray<PickedRepository> | null>(
		null,
	);
	const [pickedIds, setPickedIds] = useState<string[]>([]);
	const { start: startSetupAgent, isPending: isLaunching } =
		useStartSetupAgent();

	const needsConnecting =
		!github.appInstalled ||
		(github.accountAvailable && !github.accountConnected && !skippedAccount);

	const handleOpenChange = (nextOpen: boolean) => {
		if (!nextOpen) {
			setPicked(null);
			setPickedIds([]);
			setSkippedAccount(false);
		}
		onOpenChange(nextOpen);
	};

	const getStarted = async (
		repositories: ReadonlyArray<PickedRepository>,
		primaryId = repositories[0]?.id,
		{ startAgent = true }: { startAgent?: boolean } = {},
	) => {
		const environment = await create(repositories, primaryId);
		if (!environment) return;
		const name = environment.name;
		if (!startAgent) {
			handleOpenChange(false);
			toast.success(t({ message: `Saved ${name}` }));
			return;
		}
		const url = new URL(
			`/environments/${environment.id}`,
			env.NEXT_PUBLIC_WEB_URL,
		).toString();
		try {
			await startSetupAgent({
				organizationId,
				environment,
				prompt: setupPrompt(url),
				agent,
			});
			handleOpenChange(false);
			onStarted?.();
		} catch (error) {
			// The environment exists either way; closing keeps a retry from making a second one.
			handleOpenChange(false);
			const reason = errorMessage(error);
			toast.error(
				t({
					message: `Saved ${name}, but its setup workspace could not start: ${reason}`,
				}),
				isCloudUsageRefusal(error)
					? {
							action: {
								label: t({ message: "Open billing" }),
								onClick: () => void navigate({ to: "/settings/billing" }),
							},
						}
					: undefined,
			);
		}
	};

	return (
		<Dialog onOpenChange={handleOpenChange} open={open}>
			<DialogContent className="flex flex-col gap-0 overflow-hidden rounded-2xl p-0 sm:max-w-[480px]">
				{needsConnecting ? (
					<ConnectGitHubStep
						accountAvailable={github.accountAvailable}
						accountLogin={github.accountLogin}
						appAccountLogin={github.activeInstallation?.accountLogin ?? null}
						isLoading={github.isLoading}
						onCancel={() => handleOpenChange(false)}
						onContinue={() => setSkippedAccount(true)}
						onInstallApp={openGitHubIntegration}
					/>
				) : picked ? (
					<ChoosePrimaryStep
						isStarting={isCreating || isLaunching}
						onBack={() => setPicked(null)}
						onGetStarted={(primaryId) => getStarted(picked, primaryId)}
						onSkip={(primaryId) =>
							getStarted(picked, primaryId, { startAgent: false })
						}
						repositories={picked}
					/>
				) : (
					<PickRepositoriesStep
						initialSelectedIds={pickedIds}
						accountLogin={github.accountLogin}
						installation={github.activeInstallation}
						isStarting={isCreating || isLaunching}
						reachedLimit={reachedLimit}
						onManageEnvironments={() => {
							handleOpenChange(false);
							void navigate({ to: "/settings/environments" });
						}}
						onUpgrade={() => {
							handleOpenChange(false);
							void navigate({ to: "/settings/billing/plans" });
						}}
						onCancel={() => handleOpenChange(false)}
						onContinue={(repositories) => {
							setPickedIds(repositories.map((repository) => repository.id));
							if (repositories.length > 1) setPicked(repositories);
							else void getStarted(repositories);
						}}
						onSkip={(repositories) => {
							setPickedIds(repositories.map((repository) => repository.id));
							void getStarted(repositories, undefined, { startAgent: false });
						}}
						organizationId={organizationId}
					/>
				)}
			</DialogContent>
		</Dialog>
	);
}
