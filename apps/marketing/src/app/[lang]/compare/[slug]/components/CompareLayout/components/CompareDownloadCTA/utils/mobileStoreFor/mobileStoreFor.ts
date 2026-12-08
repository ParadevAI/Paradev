export type MobileStore = "app_store" | "google_play";

export function mobileStoreFor(
	userAgent: string,
	maxTouchPoints = 0,
): MobileStore | null {
	if (/iphone|ipad|ipod/i.test(userAgent)) return "app_store";
	if (/macintosh/i.test(userAgent) && maxTouchPoints > 1) return "app_store";
	if (/android/i.test(userAgent)) return "google_play";
	return null;
}
