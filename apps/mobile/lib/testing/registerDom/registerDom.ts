import { GlobalRegistrator } from "@happy-dom/global-registrator";

/** A DOM for one test file. Call it at the top level, before importing React, and remove it after: other files rely on `window` being undefined. */
export function registerDom(): void {
	if (!GlobalRegistrator.isRegistered) GlobalRegistrator.register();
}

export async function unregisterDom(): Promise<void> {
	if (GlobalRegistrator.isRegistered) await GlobalRegistrator.unregister();
}
