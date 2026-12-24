import "@sentry/electron/preload";

import { contextBridge, ipcRenderer, webUtils } from "electron";
import { TELEMETRY_ENABLED_CHANNEL } from "shared/telemetry-ipc";
import { exposeElectronTRPC } from "trpc-electron/main";
import { createIpcBridge } from "./ipc-bridge";

declare const __APP_VERSION__: string;

declare global {
	interface Window {
		App: typeof API;
		ipcRenderer: typeof ipcRendererAPI;
		webUtils: {
			getPathForFile: (file: File) => string;
		};
	}
}

const API = {
	sayHelloFromBridge: () => console.log("\nHello from bridgeAPI! 👋\n\n"),
	username: process.env.USER,
	appVersion: __APP_VERSION__,
	platform: process.platform,
	telemetryEnabled: ipcRenderer.sendSync(TELEMETRY_ENABLED_CHANNEL) !== false,
};

const ipcRendererAPI = createIpcBridge(ipcRenderer);

// Expose electron-trpc IPC channel FIRST (must be before contextBridge calls)
exposeElectronTRPC();

contextBridge.exposeInMainWorld("App", API);
contextBridge.exposeInMainWorld("ipcRenderer", ipcRendererAPI);
contextBridge.exposeInMainWorld("webUtils", {
	getPathForFile: (file: File) => webUtils.getPathForFile(file),
});
