import { COMPANY } from "@superset/shared/constants";
import { useEffect, useState } from "react";

interface DeviceStore {
	id: "app_store" | "google_play";
	url: string;
}

export function useDeviceStore(): DeviceStore | null {
	const [store, setStore] = useState<DeviceStore | null>(null);

	useEffect(() => {
		const { userAgent, maxTouchPoints } = navigator;
		const isIPad = /macintosh/i.test(userAgent) && maxTouchPoints > 1;
		if (isIPad || /iphone|ipad|ipod/i.test(userAgent)) {
			setStore({ id: "app_store", url: COMPANY.APP_STORE_URL });
		} else if (/android/i.test(userAgent)) {
			setStore({ id: "google_play", url: COMPANY.PLAY_STORE_URL });
		}
	}, []);

	return store;
}
