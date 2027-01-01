import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import type { TurnChangeTotals } from "@superset/chat/core";
import { useRouter } from "expo-router";
import { FileDiff } from "lucide-react-native";
import type { ChatTurn } from "../../../../hooks/useTurnChanges";
import { Diffstat } from "../../../Diffstat";
import { DockChip } from "../DockChip";

export function LiveChangesPill({
	workspaceId,
	turn,
	changes: { changedCount, additions, deletions },
}: {
	workspaceId: string;
	turn: ChatTurn;
	changes: TurnChangeTotals;
}) {
	const { t } = useLingui();
	const router = useRouter();
	return (
		<DockChip
			icon={FileDiff}
			label={t({
				message: plural(changedCount, {
					one: "Changes · # file",
					other: "Changes · # files",
				}),
			})}
			onPress={() =>
				router.navigate({
					pathname: "/(authenticated)/workspace/[id]/files-changed",
					params: {
						id: workspaceId,
						session: turn.sessionId,
						turn: turn.turnId,
					},
				})
			}
		>
			<Diffstat
				additions={additions}
				className="text-[15px]"
				deletions={deletions}
			/>
		</DockChip>
	);
}
