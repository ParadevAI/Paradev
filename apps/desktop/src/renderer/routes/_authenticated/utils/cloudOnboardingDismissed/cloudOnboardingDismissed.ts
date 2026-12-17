const DISMISSED_KEY = "cloud-onboarding-dismissed-v1";

export function isCloudOnboardingDismissed(): boolean {
	try {
		return localStorage.getItem(DISMISSED_KEY) === "1";
	} catch {
		return false;
	}
}

export function dismissCloudOnboarding(): void {
	try {
		localStorage.setItem(DISMISSED_KEY, "1");
	} catch {}
}
