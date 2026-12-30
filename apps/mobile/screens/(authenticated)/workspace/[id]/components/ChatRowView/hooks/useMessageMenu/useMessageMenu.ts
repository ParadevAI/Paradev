import { useLingui } from "@lingui/react/macro";
import { showActionSheet } from "@/lib/action-sheet";

export interface MessageAction {
	label: string;
	onPress: () => void;
}

export function useMessageMenu(): (actions: MessageAction[]) => void {
	const { t } = useLingui();
	return (actions) =>
		showActionSheet(
			{
				options: [
					...actions.map((action) => action.label),
					t({ message: "Cancel" }),
				],
				cancelButtonIndex: actions.length,
			},
			(index) => actions[index]?.onPress(),
		);
}
