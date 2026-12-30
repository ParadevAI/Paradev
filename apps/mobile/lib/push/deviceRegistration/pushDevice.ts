import { apiClient } from "@/lib/trpc/client";
import { notifications } from "../notifications";
import { usePushPreferencesStore } from "../pushPreferencesStore";
import { createDeviceRegistration } from "./deviceRegistration";

export const pushDevice = createDeviceRegistration({
	notifications,
	api: {
		register: (device) => apiClient.push.registerDevice.mutate(device),
		unregister: (device) => apiClient.push.unregisterDevice.mutate(device),
	},
	store: usePushPreferencesStore,
});
