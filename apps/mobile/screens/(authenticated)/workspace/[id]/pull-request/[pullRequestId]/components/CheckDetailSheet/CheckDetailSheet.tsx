import { useLingui } from "@lingui/react/macro";
import { Stack, useRouter } from "expo-router";
import type { ComponentProps } from "react";
import { HeaderToolbar } from "@/lib/navigation";
import { CheckDetail } from "./components/CheckDetail";

/**
 * One check, close up. Leaving for GitHub is the last option rather than the
 * only one — the agent can be pointed at the failure from here.
 */
export function CheckDetailSheet(props: ComponentProps<typeof CheckDetail>) {
	const { t } = useLingui();
	const router = useRouter();

	return (
		<>
			<Stack.Screen
				options={{
					title: t({ message: "Details" }),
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
			<CheckDetail {...props} />
		</>
	);
}
