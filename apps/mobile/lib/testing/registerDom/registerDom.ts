import { GlobalRegistrator } from "@happy-dom/global-registrator";
// React keeps the timers it loads with: loaded after a DOM is registered, they die with that DOM.
import "react-dom/client";

/** A DOM for one test file. Call it at the top level, before importing a testing library, and remove it after: other files rely on `window` being undefined. */
export function registerDom(): void {
	if (!GlobalRegistrator.isRegistered) GlobalRegistrator.register();
}

export async function unregisterDom(): Promise<void> {
	if (GlobalRegistrator.isRegistered) await GlobalRegistrator.unregister();
}
