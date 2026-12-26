import { isIPad } from "@/app/[lang]/hooks/useOS";

export type MobileStore = "app_store" | "google_play";

export function mobileStoreFor(
	userAgent: string,
	maxTouchPoints = 0,
): MobileStore | null {
	if (/iphone|ipod/i.test(userAgent) || isIPad(userAgent, maxTouchPoints)) {
		return "app_store";
	}
	if (/android/i.test(userAgent)) return "google_play";
	return null;
}
