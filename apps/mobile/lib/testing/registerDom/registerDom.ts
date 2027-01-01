import { GlobalRegistrator } from "@happy-dom/global-registrator";

/** A DOM for one test file. Call it at the top level, before importing React, and remove it after: other files rely on `window` being undefined. */
export function registerDom(): void {
	if (GlobalRegistrator.isRegistered) return;
	const { queueMicrotask } = globalThis;
	GlobalRegistrator.register();
	// React keeps the first one it sees, and a removed DOM never runs its own.
	globalThis.queueMicrotask = queueMicrotask;
}

export async function unregisterDom(): Promise<void> {
	if (!GlobalRegistrator.isRegistered) return;
	// React reads `window` in the work it has scheduled.
	await new Promise((resolve) => setImmediate(resolve));
	await GlobalRegistrator.unregister();
}
