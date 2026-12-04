import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { ChoosePrimaryStep } from "renderer/routes/_authenticated/components/ChoosePrimaryStep";
import {
	type GitHubInstallationOption,
	PickRepositoriesStep,
} from "renderer/routes/_authenticated/components/PickRepositoriesStep";
import {
	type EnvironmentProject,
	type PickedRepository,
	useCreateEnvironment,
} from "renderer/routes/_authenticated/hooks/useCreateEnvironment";

interface EnvironmentStepProps {
	organizationId: string;
	project: EnvironmentProject | null;
	installation: GitHubInstallationOption | null;
	accountLogin: string | null;
	/** Leaves the onboarding to go to another screen. */
	onLeave: () => void;
	onCreated: (environmentId: string) => void;
}

/** Saves an environment without a setup agent; the typed prompt runs in it next. */
export function EnvironmentStep({
	organizationId,
	project,
	installation,
	accountLogin,
	onLeave,
	onCreated,
}: EnvironmentStepProps) {
	const navigate = useNavigate();
	const { create, isCreating, reachedLimit } = useCreateEnvironment({
		organizationId,
		project,
		enabled: true,
	});
	const [picked, setPicked] = useState<ReadonlyArray<PickedRepository> | null>(
		null,
	);
	const [pickedIds, setPickedIds] = useState<string[]>([]);

	const save = async (
		repositories: ReadonlyArray<PickedRepository>,
		primaryId?: string,
	) => {
		const environment = await create(repositories, primaryId);
		if (environment) onCreated(environment.id);
	};

	if (picked) {
		return (
			<ChoosePrimaryStep
				isStarting={isCreating}
				onBack={() => setPicked(null)}
				onGetStarted={(primaryId) => void save(picked, primaryId)}
				repositories={picked}
				startsAgent={false}
			/>
		);
	}
	return (
		<PickRepositoriesStep
			accountLogin={accountLogin}
			initialSelectedIds={pickedIds}
			installation={installation}
			isStarting={isCreating}
			onContinue={(repositories) => {
				setPickedIds(repositories.map((repository) => repository.id));
				if (repositories.length > 1) setPicked(repositories);
				else void save(repositories);
			}}
			onManageEnvironments={() => {
				onLeave();
				void navigate({ to: "/settings/environments" });
			}}
			onUpgrade={() => {
				onLeave();
				void navigate({ to: "/settings/billing/plans" });
			}}
			organizationId={organizationId}
			reachedLimit={reachedLimit}
			startsAgent={false}
		/>
	);
}
