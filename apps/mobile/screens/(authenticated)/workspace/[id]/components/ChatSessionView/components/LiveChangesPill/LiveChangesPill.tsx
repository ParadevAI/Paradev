import { plural } from "@lingui/core/macro";
import { useLingui } from "@lingui/react/macro";
import { useRouter } from "expo-router";
import { FileDiff } from "lucide-react-native";
import { Diffstat } from "../../../Diffstat";
import type { LiveChanges } from "../../hooks/useLiveChanges";
import { DockChip } from "../DockChip";

export function LiveChangesPill({
	workspaceId,
	changes,
}: {
	workspaceId: string;
	changes: LiveChanges;
}) {
	const { t } = useLingui();
	const router = useRouter();
	return (
		<DockChip
			icon={FileDiff}
			label={t({
				message: plural(changes.files, {
					one: "# file changed",
					other: "# files changed",
				}),
			})}
			onPress={() =>
				router.navigate({
					pathname: "/(authenticated)/workspace/[id]/files-changed",
					params: { id: workspaceId },
				})
			}
		>
			<Diffstat
				additions={changes.additions}
				className="text-[15px]"
				deletions={changes.deletions}
			/>
		</DockChip>
	);
}
