import type { DesktopNotification } from "@superset/shared/desktop-notification";
import { Notification } from "electron";
import { NOTIFICATION_EVENTS } from "shared/constants";
import {
	appMayChime,
	getSystemNotificationSound,
	playNotificationSound,
} from "../notification-sound";
import { getFocusedOrLastWindow } from "../window-registry/window-registry";
import { notificationsEmitter } from "./server";

/** Shows a notification sent with `superset notifications show`. */
export function showCliNotification(input: DesktopNotification): boolean {
	if (!Notification.isSupported()) return false;
	void show(input);
	return true;
}

async function show(input: DesktopNotification): Promise<void> {
	const systemSound = input.sound ? await getSystemNotificationSound() : null;
	const notification = new Notification({
		title: input.title,
		body: input.body ?? "",
		silent: systemSound === null,
		sound: systemSound ?? undefined,
	});
	notification.on("click", () => {
		const window = getFocusedOrLastWindow();
		if (window?.isMinimized()) window.restore();
		window?.show();
		window?.focus();
		if (!input.target) return;
		notificationsEmitter.emit(NOTIFICATION_EVENTS.FOCUS_NOTIFICATION_SOURCE, {
			workspaceId: input.target.workspaceId,
			source: { type: "terminal", id: input.target.terminalId },
		});
	});
	if (systemSound !== null) notification.on("failed", playNotificationSound);
	notification.show();
	if (input.sound && systemSound === null && (await appMayChime())) {
		playNotificationSound();
	}
}
