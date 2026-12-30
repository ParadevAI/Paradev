import { useQuery } from "@tanstack/react-query";
import { notifications } from "@/lib/push";

/** The system permission, read again when the user comes back from the phone's settings. */
export function useNotificationsAllowed({ enabled }: { enabled: boolean }) {
	return useQuery({
		queryKey: ["device", "notificationsAllowed"],
		queryFn: () => notifications.isAllowed(),
		networkMode: "always",
		enabled: enabled && notifications.supported,
	});
}
