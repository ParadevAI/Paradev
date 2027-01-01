import { Trans, useLingui } from "@lingui/react/macro";
import { useRouter } from "expo-router";
import { Image, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Button } from "@/components/ui/button";
import { Text } from "@/components/ui/text";
import { useReadableInset } from "@/hooks/useReadableInset";
import { AGENT_ICONS } from "@/lib/agent-icons";
import { ListRow } from "@/screens/(authenticated)/components/ListRow";
import { ListRowValue } from "@/screens/(authenticated)/components/ListRowValue";
import { useAgentCredentials } from "@/screens/(authenticated)/hooks/useAgentCredentials";
import { SIGN_IN_AGENTS } from "@/screens/(authenticated)/utils/signInAgents";
import { credentialSummary } from "./utils/credentialSummary";

export function AgentsSettingsScreen() {
	const { t } = useLingui();
	const router = useRouter();
	const readableInset = useReadableInset(24);
	const credentials = useAgentCredentials();
	const unread = !credentials.data;

	const statusOf = (agentId: string) => {
		if (unread) {
			return credentials.isError ? t({ message: "Couldn't check" }) : "";
		}
		const credential = credentials.data.find((row) => row.agent === agentId);
		return credential
			? credentialSummary(credential)
			: t({ message: "Not connected" });
	};

	return (
		<ScrollView
			className="bg-background flex-1"
			contentContainerClassName="pb-12"
			contentContainerStyle={{ paddingHorizontal: readableInset }}
		>
			<SafeAreaView edges={["left", "right"]}>
				{SIGN_IN_AGENTS.map((agent, index) => (
					<ListRow
						key={agent.id}
						icon={
							<Image
								source={AGENT_ICONS[agent.id]}
								style={{ width: 22, height: 22 }}
							/>
						}
						label={agent.label}
						trailing={<ListRowValue value={statusOf(agent.id)} />}
						onPress={
							unread
								? undefined
								: () =>
										router.push({
											pathname: "/(authenticated)/settings/agents/[agent]",
											params: { agent: agent.id },
										})
						}
						isLast={index === SIGN_IN_AGENTS.length - 1}
					/>
				))}
				{unread && credentials.isError ? (
					<Button
						variant="secondary"
						className="mt-2 self-start"
						disabled={credentials.isFetching}
						onPress={() => void credentials.refetch()}
					>
						<Text>
							<Trans>Try again</Trans>
						</Text>
					</Button>
				) : null}
				<Text variant="muted" className="mt-4">
					<Trans>
						Your cloud workspaces run each agent on your account. An account
						added in the desktop app is not listed here, and it is used first.
					</Trans>
				</Text>
			</SafeAreaView>
		</ScrollView>
	);
}
