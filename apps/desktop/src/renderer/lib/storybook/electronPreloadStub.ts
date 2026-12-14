// trpc-electron reads this global when a client module loads, so it must exist before any renderer import.
Object.assign(globalThis, {
	electronTRPC: { sendMessage: () => {}, onMessage: () => {} },
	App: {
		appVersion: "1.0.0",
		platform: "darwin",
		username: "story",
		telemetryEnabled: true,
	},
});
