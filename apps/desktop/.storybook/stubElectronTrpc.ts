// Stories have no Electron preload; calls to the main process never answer.
Object.assign(globalThis, {
	electronTRPC: { sendMessage: () => {}, onMessage: () => {} },
});
