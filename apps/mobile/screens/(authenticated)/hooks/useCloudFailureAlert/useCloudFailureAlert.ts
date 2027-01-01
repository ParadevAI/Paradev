import { useLingui } from "@lingui/react/macro";
import { Alert } from "react-native";
import { billingRefusal, errorCopy } from "@/lib/errors";
import { recordUpgradeIntent, useUpgrade } from "@/lib/upgrade";

/** Says why a cloud action failed. A plan refusal has its own title and, where the build may link to billing, a way there. */
export function useCloudFailureAlert() {
	const { t } = useLingui();
	const { canManagePlan, openBillingSettings } = useUpgrade();

	return (title: string, error: unknown, message = errorCopy(error)) => {
		const refusal = billingRefusal(error);
		if (refusal && !canManagePlan) recordUpgradeIntent("cloud-workspaces");
		Alert.alert(
			refusal?.title ?? title,
			message,
			refusal && canManagePlan
				? [
						{ style: "cancel", text: t({ message: "Dismiss" }) },
						{
							text: t({ message: "Manage plan" }),
							onPress: openBillingSettings,
						},
					]
				: undefined,
		);
	};
}
