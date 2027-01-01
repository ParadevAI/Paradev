import { useLingui } from "@lingui/react/macro";
import { errorMessage } from "@superset/i18n/errors";
import type { ShareRoleOption } from "@superset/shared/sharing";
import * as Haptics from "expo-haptics";
import { Stack, useNavigation, useRouter } from "expo-router";
import { useState } from "react";
import { Alert } from "react-native";
import { HeaderToolbar } from "@/lib/navigation";
import { useChooseGeneralAccess } from "../hooks/useChooseGeneralAccess";
import type { GeneralAccess } from "../types";
import { GeneralAccessOptions } from "./components/GeneralAccessOptions";

/**
 * General access, in two parts: `who` picks who can open it from its link,
 * `level` picks what they can do once they have.
 */
export function ShareGeneralAccessSheet({
	mode,
	general,
	roles,
}: {
	mode: "who" | "level";
	general: GeneralAccess;
	roles: ShareRoleOption[];
}) {
	const { t } = useLingui();
	const router = useRouter();
	const navigation = useNavigation();
	const [saving, setSaving] = useState(false);
	const closeIfOpen = () => {
		if (navigation.isFocused()) router.back();
	};
	const choose = useChooseGeneralAccess(general);
	const role = general.role;

	return (
		<>
			<Stack.Screen
				options={{
					title:
						mode === "who"
							? t({ message: "General access" })
							: t({ message: "Permission level" }),
				}}
			/>
			<HeaderToolbar placement="left">
				<HeaderToolbar.Button
					accessibilityLabel={t({ message: "Close" })}
					icon="close"
					onPress={() => router.back()}
				/>
			</HeaderToolbar>
			<GeneralAccessOptions
				mode={mode}
				general={general}
				roles={roles}
				onChooseWho={(value) => {
					if (saving) return;
					setSaving(true);
					void choose(value).then((applied) => {
						setSaving(false);
						if (applied) closeIfOpen();
					});
				}}
				onChooseLevel={(level) => {
					if (!role || saving || level === role.value) return;
					void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
					setSaving(true);
					role.onChange(level).then(
						() => {
							setSaving(false);
							closeIfOpen();
						},
						(error: unknown) => {
							setSaving(false);
							Alert.alert(
								errorMessage(error, t({ message: "Could not change access" })),
							);
						},
					);
				}}
			/>
		</>
	);
}
