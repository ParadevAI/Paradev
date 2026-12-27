import { useLingui } from "@lingui/react/macro";
import { electronTrpc } from "renderer/lib/electron-trpc";
import { PermissionRow } from "../PermissionRow";

interface NotificationPermissionRowProps {
	/** For a page where the row is a prompt to act, not a status list. */
	hideWhenGranted?: boolean;
}

/** macOS only: the row renders nothing where the permission cannot be read. */
export function NotificationPermissionRow({
	hideWhenGranted = false,
}: NotificationPermissionRowProps) {
	const { t } = useLingui();
	const { data: authorization } =
		electronTrpc.permissions.getNotificationAuthorization.useQuery(undefined, {
			refetchInterval: 2000,
		});
	const openSettings =
		electronTrpc.permissions.openNotificationSettings.useMutation();

	if (authorization === undefined || authorization === "unknown") return null;
	const granted = authorization === "authorized";
	if (granted && hideWhenGranted) return null;

	return (
		<PermissionRow
			label={t({ message: "Notifications" })}
			description={t({
				message:
					"macOS shows notifications and plays their sound, so Do Not Disturb can silence it.",
			})}
			granted={granted}
			onRequest={() => openSettings.mutate()}
		/>
	);
}
