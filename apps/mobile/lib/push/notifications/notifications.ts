import type { Notifications } from "./notifications.types";

export const notifications: Notifications = {
	supported: false,
	isAllowed: async () => false,
	askPermission: async () => false,
	getToken: async () => {
		throw new Error("Push notifications are not supported here");
	},
	onTokenChange: () => () => {},
	onTap: () => () => {},
	setForegroundFilter: () => {},
	unregister: async () => {},
};
