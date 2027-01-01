import { useLocalSearchParams } from "expo-router";
import { ActivitySheet } from "@/screens/(authenticated)/workspace/[id]/activity";
import { WorkspaceMessageProvider } from "@/screens/(authenticated)/workspace/[id]/providers/WorkspaceMessageProvider";

export default function ActivityRoute() {
	const { id } = useLocalSearchParams<{ id: string }>();
	return (
		<WorkspaceMessageProvider inSheet workspaceId={id}>
			<ActivitySheet />
		</WorkspaceMessageProvider>
	);
}
