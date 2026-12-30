import { Trans, useLingui } from "@lingui/react/macro";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useRef } from "react";
import { ScrollView, View } from "react-native";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/text";
import type { CloudEnvironmentRow } from "@/hooks/useCloudEnvironments";
import { useSession } from "@/lib/auth/client";
import { neverLoaded } from "@/lib/query";
import { CLOUD_TARGET_ID } from "@/screens/(authenticated)/(home)/home/components/NewChatWidget/hooks/useNewChatTargets";
import { useNewSessionPreferencesStore } from "@/screens/(authenticated)/(home)/home/components/NewChatWidget/stores/newSessionPreferencesStore";
import { useCreateEnvironment } from "../../hooks/useCreateEnvironment";
import { useEnvironmentLimit } from "../../hooks/useEnvironmentLimit";
import { useGithubInstallation } from "../../hooks/useGithubInstallation";
import {
	type GithubRepository,
	useGithubRepositories,
} from "../../hooks/useGithubRepositories";
import { EnvironmentLimitNotice } from "../EnvironmentLimitNotice";
import { InstallGithubApp } from "../InstallGithubApp";
import { PickRepositories } from "../PickRepositories";
import { RepositorySource } from "../RepositorySource";
import { SetupNotice } from "../SetupNotice";
import { useStartSetupAgent } from "./hooks/useStartSetupAgent";

export function NewEnvironmentFlow({
	organizationId,
}: {
	organizationId: string;
}) {
	const { t } = useLingui();
	const router = useRouter();
	const { forNewSession } = useLocalSearchParams<{ forNewSession?: string }>();
	const { data: session } = useSession();
	const role = session?.session?.role;
	const setProject = useNewSessionPreferencesStore((state) => state.setProject);
	const setEnvironment = useNewSessionPreferencesStore(
		(state) => state.setEnvironment,
	);

	const limit = useEnvironmentLimit(organizationId);
	const github = useGithubInstallation(organizationId);
	const { installation } = github;
	const repositories = useGithubRepositories({
		organizationId,
		lastSyncedAt: installation?.lastSyncedAt ?? null,
		enabled: installation !== null,
	});
	const createEnvironment = useCreateEnvironment(organizationId);
	const startSetupAgent = useStartSetupAgent();

	const pickForNewSession = (environment: CloudEnvironmentRow) => {
		const projectId = environment.repositories[0]?.fullName.toLowerCase();
		if (!projectId) return;
		setProject(CLOUD_TARGET_ID, projectId);
		setEnvironment(projectId, environment.id);
	};

	const inFlight = useRef(false);
	const create = async (
		picked: readonly [GithubRepository, ...GithubRepository[]],
		{ startAgent }: { startAgent: boolean },
	) => {
		if (inFlight.current) return;
		inFlight.current = true;
		try {
			const environment = await createEnvironment.mutateAsync(picked);
			if (forNewSession) pickForNewSession(environment);
			if (startAgent) await startSetupAgent(environment);
			else router.back();
		} catch {
			// Each mutation shows its own failure.
		} finally {
			inFlight.current = false;
		}
	};

	if (limit.reached) {
		return (
			<ScrollView className="bg-background flex-1">
				<EnvironmentLimitNotice {...limit.reached} />
			</ScrollView>
		);
	}

	if (
		neverLoaded(github.query) ||
		(installation && neverLoaded(repositories))
	) {
		return (
			<ScrollView className="bg-background flex-1">
				<SetupNotice message={t({ message: "Could not load repositories." })}>
					<Button
						size="sm"
						variant="secondary"
						onPress={() =>
							void (installation ? repositories : github.query).refetch()
						}
					>
						<Text>
							<Trans>Try again</Trans>
						</Text>
					</Button>
				</SetupNotice>
			</ScrollView>
		);
	}

	if (!limit.isPending && github.query.isSuccess && !installation) {
		return (
			<ScrollView className="bg-background flex-1">
				<InstallGithubApp
					canInstall={role === "owner" || role === "admin"}
					inPlan={github.syncAllowed.data !== false}
					isBusy={github.syncAllowed.isPending || github.isOpening}
					isChecking={github.query.isFetching}
					onInstall={github.install}
					onCheckAgain={() => void github.query.refetch()}
				/>
			</ScrollView>
		);
	}

	if (limit.isPending || !repositories.data) {
		return (
			<View className="bg-background flex-1 items-center py-16">
				<Spinner />
			</View>
		);
	}

	const isFirstSync =
		installation?.lastSyncedAt === null && repositories.data.length === 0;
	return (
		<PickRepositories
			isLoading={isFirstSync}
			isStarting={createEnvironment.isPending}
			repositories={repositories.data}
			source={
				<RepositorySource
					count={isFirstSync ? null : repositories.data.length}
					isOpening={github.isOpening}
					isRefreshing={github.isSyncing}
					onAddMore={github.configure}
					onRefresh={github.sync}
				/>
			}
			onSave={(picked) => void create(picked, { startAgent: false })}
			onSetUp={(picked) => void create(picked, { startAgent: true })}
		/>
	);
}
