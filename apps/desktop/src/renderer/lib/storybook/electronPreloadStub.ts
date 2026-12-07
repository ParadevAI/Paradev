// trpc-electron reads this global when a client module loads, so it must exist before any renderer import.
Object.assign(globalThis, {
	electronTRPC: { sendMessage: () => {}, onMessage: () => {} },
});
