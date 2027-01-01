import { useLocalSearchParams } from "expo-router";
import { WorkspaceMessageProvider } from "@/screens/(authenticated)/workspace/[id]/providers/WorkspaceMessageProvider";
import { WorkspaceScreen } from "@/screens/(authenticated)/workspace/[id]/WorkspaceScreen";

export default function WorkspaceRoute() {
	const { id } = useLocalSearchParams<{ id: string }>();
	return (
		<WorkspaceMessageProvider key={id} workspaceId={id}>
			<WorkspaceScreen />
		</WorkspaceMessageProvider>
	);
}
