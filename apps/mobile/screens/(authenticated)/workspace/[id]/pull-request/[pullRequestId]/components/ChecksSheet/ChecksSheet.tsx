import { useLingui } from "@lingui/react/macro";
import { Stack, useRouter } from "expo-router";
import { HeaderToolbar } from "@/lib/navigation";
import type { PullRequestCheck } from "../../../../utils/pullRequest";
import { ChecksList } from "./components/ChecksList";
import { checksFilterState } from "./utils/checksFilter";

/**
 * Every check, filterable. The filter cannot share the header title slot
 * with the ✕ and Fix All — there is not enough width for four segments.
 */
export function ChecksSheet({
	checks,
	onOpenCheck,
	onFixAll,
}: {
	checks: PullRequestCheck[];
	onOpenCheck?: (check: PullRequestCheck) => void;
	onFixAll?: () => void;
}) {
	const { t } = useLingui();
	const router = useRouter();
	const { counts } = checksFilterState(checks, "all");

	return (
		<>
			<Stack.Screen
				options={{
					headerTitle: t({ message: "Checks" }),
				}}
			/>
			<HeaderToolbar placement="left">
				<HeaderToolbar.Button
					accessibilityLabel={t({
						message: "Close",
					})}
					icon="close"
					onPress={() => router.back()}
				/>
			</HeaderToolbar>
			{counts.failed > 0 && onFixAll ? (
				<HeaderToolbar placement="right">
					<HeaderToolbar.Button
						accessibilityLabel={t({
							message: "Fix all failing checks",
						})}
						icon="fix"
						onPress={onFixAll}
					/>
				</HeaderToolbar>
			) : null}
			<ChecksList checks={checks} onOpenCheck={onOpenCheck} />
		</>
	);
}
