import { useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import { isCloudUsageRefusal } from "@superset/shared/billing";
import { Dialog, DialogContent } from "@superset/ui/dialog";
import { toast } from "@superset/ui/sonner";
import { useNavigate } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { env } from "renderer/env.renderer";
import { cloudTrpc } from "renderer/lib/cloud-trpc";
import { ConnectGitHubStep } from "renderer/routes/_authenticated/components/ConnectGitHubStep";
import { useGitHubConnection } from "renderer/routes/_authenticated/hooks/useGitHubConnection";
import { environmentSetupAgentPrompt } from "renderer/routes/_authenticated/utils/environmentSetupPrompt";
import { ChoosePrimaryStep } from "./components/ChoosePrimaryStep";
import { PickRepositoriesStep } from "./components/PickRepositoriesStep";
import { useStartSetupAgent } from "./hooks/useStartSetupAgent";
import { type EnvironmentProject, projectToLink } from "./utils/projectToLink";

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
	const utils = cloudTrpc.useUtils();
	const github = useGitHubConnection(organizationId, open);
	const usage = cloudTrpc.billing.environmentUsage.useQuery(undefined, {
		enabled: open,
	});
	const navigate = useNavigate();
	const [skippedAccount, setSkippedAccount] = useState(false);
	// Set once several repositories are picked: the step that asks for the primary.
	const [picked, setPicked] = useState<ReadonlyArray<{
		id: string;
		name: string;
		fullName: string;
	}> | null>(null);
	const [pickedIds, setPickedIds] = useState<string[]>([]);
	const inFlightRef = useRef(false);
	const create = cloudTrpc.environment.create.useMutation();
	const { start: startSetupAgent, isPending: isLaunching } =
		useStartSetupAgent();

	const needsConnecting =
		!github.appInstalled ||
		(github.accountAvailable && !github.accountConnected && !skippedAccount);

	const reachedLimit =
		usage.data?.limit != null && usage.data.used >= usage.data.limit
			? usage.data.limit
			: null;

	const handleOpenChange = (nextOpen: boolean) => {
		if (!nextOpen) {
			setPicked(null);
			setPickedIds([]);
			setSkippedAccount(false);
		}
		onOpenChange(nextOpen);
	};

	const getStarted = async (
		repositories: ReadonlyArray<{ id: string; name: string; fullName: string }>,
		primaryId = repositories[0]?.id,
		{ startAgent = true }: { startAgent?: boolean } = {},
	) => {
		const primary = repositories.find(
			(repository) => repository.id === primaryId,
		);
		if (!primary || inFlightRef.current) return;
		inFlightRef.current = true;
		const projectId = projectToLink(project, primary.fullName);
		let environment: Awaited<ReturnType<typeof create.mutateAsync>>;
		try {
			environment = await create.mutateAsync({
				organizationId,
				name: primary.name,
				repositoryIds: [
					primary.id,
					...repositories
						.filter((repository) => repository.id !== primary.id)
						.map((repository) => repository.id),
				],
				primaryRepositoryId: primary.id,
				scope: "personal",
				...(projectId ? { projectId } : {}),
			});
		} catch (error) {
			inFlightRef.current = false;
			toast.error(errorMessage(error));
			return;
		}
		void utils.environment.list.invalidate();
		void utils.billing.environmentUsage.invalidate();
		const name = environment.name;
		if (!startAgent) {
			inFlightRef.current = false;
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
		} finally {
			inFlightRef.current = false;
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
					/>
				) : picked ? (
					<ChoosePrimaryStep
						isStarting={create.isPending || isLaunching}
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
						isStarting={create.isPending || isLaunching}
						reachedLimit={reachedLimit}
						onManageEnvironments={() => {
							handleOpenChange(false);
							void navigate({ to: "/settings/environments" });
						}}
						onUpgrade={() => {
							handleOpenChange(false);
							void navigate({ to: "/settings/billing" });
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
