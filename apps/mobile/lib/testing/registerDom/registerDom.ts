import { GlobalRegistrator } from "@happy-dom/global-registrator";

// React reads two things once, when it loads: whether there is a DOM, without which
// text fields send no change event, and the timers, which die with the DOM they came from.
if (!GlobalRegistrator.isRegistered) {
	const { setTimeout, clearTimeout, setImmediate, queueMicrotask } = globalThis;
	GlobalRegistrator.register();
	Object.assign(globalThis, {
		setTimeout,
		clearTimeout,
		setImmediate,
		queueMicrotask,
	});
	require("react-dom/client");
	await GlobalRegistrator.unregister();
}

/** A DOM for one test file. Call it at the top level, before importing a testing library, and remove it after: other files rely on `window` being undefined. */
export function registerDom(): void {
	if (!GlobalRegistrator.isRegistered) GlobalRegistrator.register();
}

export async function unregisterDom(): Promise<void> {
	if (!GlobalRegistrator.isRegistered) return;
	// React reads `window` in the work it has scheduled.
	await new Promise((resolve) => setImmediate(resolve));
	await GlobalRegistrator.unregister();
}
