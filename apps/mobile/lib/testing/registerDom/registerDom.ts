import { GlobalRegistrator } from "@happy-dom/global-registrator";

/** A DOM for one test file: register it before the file's tests and remove it after, as other files rely on `window` being undefined. */
export function registerDom(): void {
	if (!GlobalRegistrator.isRegistered) GlobalRegistrator.register();
	(
		globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
	).IS_REACT_ACT_ENVIRONMENT = true;
}

export async function unregisterDom(): Promise<void> {
	if (GlobalRegistrator.isRegistered) await GlobalRegistrator.unregister();
}
