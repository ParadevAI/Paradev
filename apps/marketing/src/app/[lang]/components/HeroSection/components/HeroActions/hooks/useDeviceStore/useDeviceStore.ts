import { useEffect, useState } from "react";
import { isIPad } from "@/app/[lang]/hooks/useOS";

type DeviceStore = "app_store" | "google_play";

export function useDeviceStore(): DeviceStore | null {
	const [store, setStore] = useState<DeviceStore | null>(null);

	useEffect(() => {
		const { userAgent, maxTouchPoints } = navigator;
		if (/iphone|ipod/i.test(userAgent) || isIPad(userAgent, maxTouchPoints)) {
			setStore("app_store");
		} else if (/android/i.test(userAgent)) {
			setStore("google_play");
		}
	}, []);

	return store;
}
