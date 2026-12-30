import Constants from "expo-constants";
import {
	AndroidImportance,
	addNotificationResponseReceivedListener,
	addPushTokenListener,
	clearLastNotificationResponse,
	getDevicePushTokenAsync,
	getExpoPushTokenAsync,
	getLastNotificationResponse,
	getPermissionsAsync,
	type NotificationResponse,
	requestPermissionsAsync,
	setNotificationChannelAsync,
	setNotificationHandler,
	unregisterForNotificationsAsync,
} from "expo-notifications";
import type { Notifications } from "./notifications.types";

let deviceToken: string | null = null;

export const notifications: Notifications = {
	supported: true,

	isAllowed: async () => (await getPermissionsAsync()).granted,

	async askPermission() {
		// Android 13 shows the prompt only when the app has a channel; iOS ignores this.
		await setNotificationChannelAsync("default", {
			name: "Paradev",
			importance: AndroidImportance.HIGH,
		});
		return (await requestPermissionsAsync()).granted;
	},

	async getToken() {
		const devicePushToken = await getDevicePushTokenAsync();
		deviceToken = String(devicePushToken.data);
		const { data } = await getExpoPushTokenAsync({
			projectId: Constants.expoConfig?.extra?.eas?.projectId,
			devicePushToken,
		});
		return data;
	},

	onTokenChange(listener) {
		// Reading the token also fires this, so an unchanged one must not start a read.
		const subscription = addPushTokenListener(({ data }) => {
			if (String(data) !== deviceToken) listener();
		});
		return () => subscription.remove();
	},

	onTap(listener) {
		let handled: string | null = null;
		const handle = (response: NotificationResponse) => {
			const { request, date } = response.notification;
			const tap = `${request.identifier}:${date}`;
			clearLastNotificationResponse();
			if (tap === handled) return;
			handled = tap;
			listener(request.content.data);
		};
		const launchedBy = getLastNotificationResponse();
		if (launchedBy) handle(launchedBy);
		const subscription = addNotificationResponseReceivedListener(handle);
		return () => subscription.remove();
	},

	setForegroundFilter(isShown) {
		setNotificationHandler({
			handleNotification: async ({ request }) => {
				const shown = isShown(request.content.data);
				return {
					shouldShowBanner: shown,
					shouldShowList: shown,
					shouldPlaySound: shown,
					shouldSetBadge: false,
				};
			},
		});
	},

	unregister: () => unregisterForNotificationsAsync(),
};
