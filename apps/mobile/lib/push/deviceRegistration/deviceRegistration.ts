import type { Notifications } from "../notifications";

const REFRESH_MS = 24 * 60 * 60 * 1000;
const SIGN_OUT_BUDGET_MS = 3_000;

export interface DeviceDetails {
	userId: string;
	sessionId: string;
	locale: string;
	followedWorkspaceIds: string[];
}

interface RegisteredDevice {
	deviceId: string;
	token: string;
	locale: string;
	followedWorkspaceIds: string[];
}

interface DeviceRegistrationDeps {
	notifications: Pick<Notifications, "isAllowed" | "getToken" | "unregister">;
	api: {
		register(device: RegisteredDevice): Promise<unknown>;
		unregister(device: { deviceId: string }): Promise<unknown>;
	};
	store: {
		getState(): {
			wanted: boolean | null;
			deviceId: string;
			registered: boolean;
			setRegistered(registered: boolean): void;
		};
	};
	now?: () => number;
	signOutBudgetMs?: number;
}

/** Keeps the API's record of this phone in step with the toggle and the system permission. */
export function createDeviceRegistration({
	notifications,
	api,
	store,
	now = Date.now,
	signOutBudgetMs = SIGN_OUT_BUDGET_MS,
}: DeviceRegistrationDeps) {
	let last: { key: string; at: number } | null = null;
	let sessionId: string | null = null;
	let endedSessionId: string | null = null;
	let queue: Promise<unknown> = Promise.resolve();

	// A register that is still on its way must not land after the unregister that follows it.
	const inOrder = <T>(task: () => Promise<T>): Promise<T> => {
		const run = queue.then(task);
		queue = run.catch(() => {});
		return run;
	};

	return {
		async sync(details: DeviceDetails): Promise<void> {
			sessionId = details.sessionId;
			const isOn =
				store.getState().wanted === true && (await notifications.isAllowed());
			// Outside the queue: with Apple's push service out of reach, iOS never answers this.
			const token = isOn ? await notifications.getToken() : null;
			await inOrder(async () => {
				if (details.sessionId === endedSessionId) return;
				const { wanted, deviceId, registered, setRegistered } =
					store.getState();
				if (!wanted || token === null) {
					last = null;
					if (!registered) return;
					await api.unregister({ deviceId });
					setRegistered(false);
					return;
				}
				const { userId, locale, followedWorkspaceIds } = details;
				const device = { deviceId, token, locale, followedWorkspaceIds };
				const key = JSON.stringify([userId, device]);
				if (last?.key === key && now() - last.at < REFRESH_MS) return;
				setRegistered(true);
				await api.register(device);
				last = { key, at: now() };
			});
		},

		/** Before sign-out, while the session can still name the user. Never holds it up for long. */
		async signOut(): Promise<void> {
			endedSessionId = sessionId;
			let timer: ReturnType<typeof setTimeout> | undefined;
			const removed = inOrder(async () => {
				const { deviceId, registered, setRegistered } = store.getState();
				last = null;
				if (!registered) return;
				// Offline, only the phone can stop: the next push then finds the token dead.
				await Promise.allSettled([
					api.unregister({ deviceId }),
					notifications.unregister(),
				]);
				setRegistered(false);
			});
			await Promise.race([
				removed,
				new Promise<void>((resolve) => {
					timer = setTimeout(() => resolve(), signOutBudgetMs);
				}),
			]);
			clearTimeout(timer);
		},
	};
}
