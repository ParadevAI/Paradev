import { shell } from "electron";
import {
	getNotificationAuthorization,
	requestNotificationAuthorization,
} from "main/lib/notification-permission";
import { publicProcedure, router } from "..";
import {
	getPermissionStatus,
	requestAccessibility,
	requestAppleEvents,
	requestFullDiskAccess,
	requestLocalNetwork,
	requestMicrophone,
} from "./permissions/native-permissions";

export const createPermissionsRouter = () => {
	return router({
		getStatus: publicProcedure.query(() => {
			return getPermissionStatus();
		}),

		requestFullDiskAccess: publicProcedure.mutation(async () => {
			await requestFullDiskAccess();
		}),

		requestAccessibility: publicProcedure.mutation(async () => {
			await requestAccessibility();
		}),

		requestMicrophone: publicProcedure.mutation(async () => {
			return requestMicrophone();
		}),

		requestAppleEvents: publicProcedure.mutation(async () => {
			await requestAppleEvents();
		}),

		requestLocalNetwork: publicProcedure.mutation(async () => {
			await requestLocalNetwork();
		}),

		/** macOS only; `unknown` elsewhere. */
		getNotificationAuthorization: publicProcedure.query(() => {
			return getNotificationAuthorization();
		}),

		requestNotifications: publicProcedure.mutation(() => {
			return requestNotificationAuthorization((url) => shell.openExternal(url));
		}),
	});
};
