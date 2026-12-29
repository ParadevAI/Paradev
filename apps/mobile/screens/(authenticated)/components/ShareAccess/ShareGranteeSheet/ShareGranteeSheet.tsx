import { useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import type { ShareGrantee, ShareRoleOption } from "@superset/shared/sharing";
import * as Haptics from "expo-haptics";
import { Stack, useRouter } from "expo-router";
import { Alert } from "react-native";
import { HeaderToolbar } from "@/lib/navigation";
import { GranteeAccessList } from "./components/GranteeAccessList";

/** One person's, team's or invite's access: pick a role, or take access away. */
export function ShareGranteeSheet({
	grantee,
	roles,
	onSetRole,
	onRemove,
}: {
	grantee: ShareGrantee | undefined;
	roles: ShareRoleOption[];
	/** Absent where there is only one role. */
	onSetRole?: (role: string) => Promise<unknown>;
	onRemove: () => Promise<unknown>;
}) {
	const { t } = useLingui();
	const router = useRouter();
	const name = grantee
		? grantee.kind === "invitation"
			? grantee.email
			: grantee.name
		: "";

	const run = (action: () => Promise<unknown>, fallback: string) => {
		action().then(
			() => router.back(),
			(error: unknown) => Alert.alert(errorMessage(error, fallback)),
		);
	};

	return (
		<>
			<Stack.Screen options={{ title: name }} />
			<HeaderToolbar placement="left">
				<HeaderToolbar.Button
					accessibilityLabel={t({ message: "Close" })}
					icon="close"
					onPress={() => router.back()}
				/>
			</HeaderToolbar>
			<GranteeAccessList
				grantee={grantee}
				roles={roles}
				onSetRole={
					onSetRole
						? (role) => {
								void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
								run(
									() => onSetRole(role),
									t({ message: "Could not change access" }),
								);
							}
						: undefined
				}
				onRemove={() => {
					void Haptics.notificationAsync(
						Haptics.NotificationFeedbackType.Warning,
					);
					run(onRemove, t({ message: "Could not remove access" }));
				}}
			/>
		</>
	);
}
