import { useLingui } from "@lingui/react/macro";
import {
	useFocusEffect,
	useLocalSearchParams,
	useNavigation,
	useRouter,
} from "expo-router";
import { useCallback, useRef, useState } from "react";
import { ScrollView, View } from "react-native";
import { Spinner } from "@/components/ui/spinner";
import type { CloudEnvironmentRow } from "@/hooks/useCloudEnvironments";
import { useSession } from "@/lib/auth/client";
import { CLOUD_TARGET_ID } from "@/screens/(authenticated)/(home)/home/components/NewChatWidget/hooks/useNewChatTargets";
import { cloudProjects } from "@/screens/(authenticated)/(home)/home/components/NewChatWidget/hooks/useNewChatTargets/utils/cloudProjects";
import { useNewSessionPreferencesStore } from "@/screens/(authenticated)/(home)/home/components/NewChatWidget/stores/newSessionPreferencesStore";
import { LoadFailedNotice } from "@/screens/(authenticated)/components/LoadFailedNotice";
import { useCreateEnvironment } from "../../hooks/useCreateEnvironment";
import { useEnvironmentUsage } from "../../hooks/useEnvironmentUsage";
import { type GithubRepository, useGithubApp } from "../../hooks/useGithubApp";
import { setupStep } from "../../utils/setupStep";
import { EnvironmentLimitNotice } from "../EnvironmentLimitNotice";
import { InstallGithubApp } from "../InstallGithubApp";
import { PickRepositories } from "../PickRepositories";
import { RepositorySource } from "../RepositorySource";
import { useStartSetupAgent } from "./hooks/useStartSetupAgent";

const NO_LIMIT = { data: null, errorUpdateCount: 0 };

export function NewEnvironmentFlow({
	organizationId,
}: {
	organizationId: string;
}) {
	const { t } = useLingui();
	const router = useRouter();
	const navigation = useNavigation();
	const { forNewSession } = useLocalSearchParams<{ forNewSession?: string }>();
	const { data: session } = useSession();
	const role = session?.session?.role;
	const setProject = useNewSessionPreferencesStore((state) => state.setProject);
	const setEnvironment = useNewSessionPreferencesStore(
		(state) => state.setEnvironment,
	);

	const usage = useEnvironmentUsage(organizationId);
	const app = useGithubApp(organizationId);
	const createEnvironment = useCreateEnvironment(organizationId);
	const startSetupAgent = useStartSetupAgent();

	const pickForNewSession = (environment: CloudEnvironmentRow) => {
		const [project] = cloudProjects([environment]);
		if (!project) return;
		setProject(CLOUD_TARGET_ID, project.id);
		setEnvironment(project.id, environment.id);
	};

	// Another screen can be in front when the save ends; this one closes once it is back.
	const [isDone, setIsDone] = useState(false);
	useFocusEffect(
		useCallback(() => {
			if (isDone) router.back();
		}, [isDone, router]),
	);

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
			const inPlace = startAgent && navigation.isFocused();
			if (!inPlace) setIsDone(true);
			if (startAgent) {
				await startSetupAgent(environment, {
					show: inPlace ? "replace" : "background",
				});
			}
		} catch {
			// Each mutation shows its own failure.
		} finally {
			inFlight.current = false;
		}
	};

	const step = setupStep({
		// This screen's own save can use the last one while it closes.
		usage: createEnvironment.isSuccess ? NO_LIMIT : usage,
		github: app.github,
		awaited: app.awaited,
		syncAllowed: app.syncAllowed,
	});

	switch (step.kind) {
		case "loading":
			return (
				<View className="bg-background flex-1 items-center py-16">
					<Spinner />
				</View>
			);
		case "limit":
			return (
				<ScrollView className="bg-background flex-1">
					<EnvironmentLimitNotice used={step.used} limit={step.limit} />
				</ScrollView>
			);
		case "failed":
			return (
				<ScrollView className="bg-background flex-1">
					<LoadFailedNotice
						message={t({ message: "Could not load repositories." })}
						onRetry={() => void app[step.read].refetch()}
					/>
				</ScrollView>
			);
		case "connect":
			return (
				<ScrollView className="bg-background flex-1">
					<InstallGithubApp
						canInstall={role === "owner" || role === "admin"}
						inPlan={step.inPlan}
						isBusy={app.isOpening}
						isChecking={app.github.isFetching}
						onInstall={app.install}
						onCheckAgain={() => void app.github.refetch()}
					/>
				</ScrollView>
			);
		case "pick":
			return (
				<PickRepositories
					sync={step.sync}
					isStarting={
						createEnvironment.isPending || createEnvironment.isSuccess
					}
					repositories={step.repositories}
					source={
						<RepositorySource
							count={step.sync === "synced" ? step.repositories.length : null}
							isOpening={app.isOpening}
							isRefreshing={app.isSyncing}
							onAddMore={app.configure}
							onRefresh={step.sync === "failed" ? null : app.sync}
						/>
					}
					onRetry={app.sync}
					onSave={(picked) => void create(picked, { startAgent: false })}
					onSetUp={(picked) => void create(picked, { startAgent: true })}
				/>
			);
	}
}
