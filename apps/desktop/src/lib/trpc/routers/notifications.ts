import { observable } from "@trpc/server/observable";
import type {
	BrowserWindow,
	Notification as ElectronNotification,
} from "electron";
import { app, Notification } from "electron";
import { setBadgeCount } from "main/lib/dock-icon";
import {
	appMayChime,
	getSystemNotificationSound,
	playNotificationSound,
} from "main/lib/notification-sound";
import { notificationsEmitter } from "main/lib/notifications/server";
import { NOTIFICATION_EVENTS } from "shared/constants";
import type { NotificationSourceFocusTarget } from "shared/notification-types";
import { z } from "zod";
import { publicProcedure, router } from "..";

type NotificationEvent =
	| {
			type: typeof NOTIFICATION_EVENTS.FOCUS_NOTIFICATION_SOURCE;
			data?: NotificationSourceFocusTarget;
	  }
	| {
			type: typeof NOTIFICATION_EVENTS.SETTINGS_EXTERNAL_CHANGE;
			data?: { themeState?: unknown };
	  }
	| { type: typeof NOTIFICATION_EVENTS.OPEN_ROUTE; data?: { path: string } }
	| {
			type: typeof NOTIFICATION_EVENTS.NOTIFICATION_REPLY;
			data?: NotificationReply;
	  };

type NotificationReply = { target: string; text: string };

const notificationSourceSchema = z.discriminatedUnion("type", [
	z.object({ type: z.literal("terminal"), id: z.string().min(1) }),
	z.object({ type: z.literal("chat"), id: z.string().min(1) }),
]);

const showNativeInputSchema = z.object({
	title: z.string().min(1),
	subtitle: z.string().optional(),
	body: z.string(),
	/** Asks for the ringtone; `appChimes` in the result says who plays it. */
	chime: z.boolean().default(false),
	clickTarget: z
		.object({
			workspaceId: z.string().min(1),
			source: notificationSourceSchema,
		})
		.optional(),
	/** An app route the click opens, e.g. `/channels/<id>`. */
	clickPath: z.string().startsWith("/").optional(),
	/** macOS and Windows: removable with `Notification.remove()`. */
	id: z.string().min(1).optional(),
	/** Stacks a conversation's notifications; `closeGroup` removes them. */
	groupId: z.string().min(1).optional(),
	/** Adds an inline Reply; `replyTarget` comes back with the typed text. */
	replyTarget: z.string().min(1).optional(),
});
type ShowNativeInput = z.infer<typeof showNativeInputSchema>;

const activeNativeNotifications = new Map<string, ElectronNotification>();
let nativeNotificationCounter = 0;

function focusWindow(getWindow: () => BrowserWindow | null): void {
	const window = getWindow();
	if (!window) return;
	if (window.isMinimized()) {
		window.restore();
	}
	window.show();
	window.focus();
}

function getNativeNotificationKey(input: ShowNativeInput): string {
	const target = input.clickTarget;
	if (!target) return `_native_${nativeNotificationCounter++}`;
	return `${target.workspaceId}:${target.source.type}:${target.source.id}`;
}

function trackNativeNotification(
	key: string,
	notification: ElectronNotification,
): void {
	const previous = activeNativeNotifications.get(key);
	previous?.close();
	activeNativeNotifications.set(key, notification);

	const untrack = () => {
		if (activeNativeNotifications.get(key) === notification) {
			activeNativeNotifications.delete(key);
		}
	};
	notification.on("click", untrack);
	notification.on("close", untrack);
}

export const createNotificationsRouter = (
	getWindow: () => BrowserWindow | null,
) => {
	return router({
		showNative: publicProcedure
			.input(showNativeInputSchema)
			.mutation(async ({ input }) => {
				const sound = input.chime ? await getSystemNotificationSound() : null;
				const appChimes =
					input.chime && sound === null && (await appMayChime());

				if (!Notification.isSupported()) {
					return {
						success: false as const,
						reason: "unsupported" as const,
						appChimes,
					};
				}

				const notification = new Notification({
					title: input.title,
					subtitle: process.platform === "darwin" ? input.subtitle : undefined,
					body:
						process.platform !== "darwin" && input.subtitle
							? `${input.subtitle}\n${input.body}`
							: input.body,
					silent: sound === null,
					sound: sound ?? undefined,
					id: input.id,
					groupId: input.groupId,
					hasReply: input.replyTarget !== undefined,
				});
				const key = getNativeNotificationKey(input);
				trackNativeNotification(key, notification);
				if (sound !== null) notification.on("failed", playNotificationSound);

				const { replyTarget } = input;
				if (replyTarget) {
					notification.on("reply", (details) => {
						const text = details.reply.trim();
						if (!text) return;
						notificationsEmitter.emit(NOTIFICATION_EVENTS.NOTIFICATION_REPLY, {
							target: replyTarget,
							text,
						});
					});
				}

				notification.on("click", () => {
					focusWindow(getWindow);
					if (input.clickPath) {
						notificationsEmitter.emit(NOTIFICATION_EVENTS.OPEN_ROUTE, {
							path: input.clickPath,
						});
					}
					if (!input.clickTarget) return;
					notificationsEmitter.emit(
						NOTIFICATION_EVENTS.FOCUS_NOTIFICATION_SOURCE,
						input.clickTarget,
					);
				});

				notification.show();
				return { success: true as const, appChimes };
			}),

		closeGroup: publicProcedure
			.input(z.object({ groupId: z.string().min(1) }))
			.mutation(({ input }) => {
				if (process.platform === "darwin" || process.platform === "win32") {
					Notification.removeGroup(input.groupId);
				}
				return { success: true as const };
			}),

		/** macOS only: once, or until the app is focused. */
		bounceDock: publicProcedure
			.input(z.object({ untilFocused: z.boolean() }))
			.mutation(({ input }) => {
				app.dock?.bounce(input.untilFocused ? "critical" : "informational");
				return { success: true as const };
			}),

		setDockBadge: publicProcedure
			.input(
				z.object({
					count: z.number().int().min(0),
					/** A dot when the count is 0; macOS only. */
					dot: z.boolean().optional(),
				}),
			)
			.mutation(({ input }) => {
				setBadgeCount(input.count, input.dot);
				return { success: true as const };
			}),

		subscribe: publicProcedure.subscription(() => {
			return observable<NotificationEvent>((emit) => {
				const onFocusNotificationSource = (
					data: NotificationSourceFocusTarget,
				) => {
					emit.next({
						type: NOTIFICATION_EVENTS.FOCUS_NOTIFICATION_SOURCE,
						data,
					});
				};

				const onSettingsExternalChange = (data: { themeState?: unknown }) => {
					emit.next({
						type: NOTIFICATION_EVENTS.SETTINGS_EXTERNAL_CHANGE,
						data,
					});
				};

				notificationsEmitter.on(
					NOTIFICATION_EVENTS.FOCUS_NOTIFICATION_SOURCE,
					onFocusNotificationSource,
				);
				notificationsEmitter.on(
					NOTIFICATION_EVENTS.SETTINGS_EXTERNAL_CHANGE,
					onSettingsExternalChange,
				);
				const onOpenRoute = (data: { path: string }) => {
					emit.next({ type: NOTIFICATION_EVENTS.OPEN_ROUTE, data });
				};
				notificationsEmitter.on(NOTIFICATION_EVENTS.OPEN_ROUTE, onOpenRoute);
				const onReply = (data: NotificationReply) => {
					emit.next({ type: NOTIFICATION_EVENTS.NOTIFICATION_REPLY, data });
				};
				notificationsEmitter.on(
					NOTIFICATION_EVENTS.NOTIFICATION_REPLY,
					onReply,
				);

				return () => {
					notificationsEmitter.off(
						NOTIFICATION_EVENTS.FOCUS_NOTIFICATION_SOURCE,
						onFocusNotificationSource,
					);
					notificationsEmitter.off(
						NOTIFICATION_EVENTS.SETTINGS_EXTERNAL_CHANGE,
						onSettingsExternalChange,
					);
					notificationsEmitter.off(NOTIFICATION_EVENTS.OPEN_ROUTE, onOpenRoute);
					notificationsEmitter.off(
						NOTIFICATION_EVENTS.NOTIFICATION_REPLY,
						onReply,
					);
				};
			});
		}),
	});
};
