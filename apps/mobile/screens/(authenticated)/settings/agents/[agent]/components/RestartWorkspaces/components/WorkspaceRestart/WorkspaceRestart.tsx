import { useMachineControls } from "@/screens/(authenticated)/hooks/useMachineControls";
import { RestartRow } from "./components/RestartRow";

export function WorkspaceRestart({
	workspace,
	restarted,
	onRestarted,
	isLast,
}: {
	workspace: { id: string; name: string };
	restarted: boolean;
	onRestarted: (workspaceId: string) => void;
	isLast: boolean;
}) {
	const { busy, confirmRestart } = useMachineControls(workspace.id);
	return (
		<RestartRow
			name={workspace.name}
			state={busy ? "restarting" : restarted ? "restarted" : "offered"}
			onRestart={() =>
				confirmRestart({ onRestarted: () => onRestarted(workspace.id) })
			}
			isLast={isLast}
		/>
	);
}
