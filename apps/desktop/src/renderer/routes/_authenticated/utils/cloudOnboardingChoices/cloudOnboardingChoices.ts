const CHOICES_KEY = "cloud-onboarding-choices-v1";
const MAX_USERS = 20;

interface CloudOnboardingChoice {
	/** Chose "Don't show this again": no launch or upgrade opens. */
	dismissed?: true;
	/** Went on to the first task once: no more opens on app start. */
	reachedFirstTask?: true;
}

type Choices = Record<string, CloudOnboardingChoice>;

function read(): Choices {
	try {
		const parsed: unknown = JSON.parse(
			localStorage.getItem(CHOICES_KEY) ?? "{}",
		);
		return parsed && typeof parsed === "object" && !Array.isArray(parsed)
			? (parsed as Choices)
			: {};
	} catch {
		return {};
	}
}

function update(userId: string, choice: CloudOnboardingChoice): void {
	const choices = read();
	const next = { ...choices[userId], ...choice };
	delete choices[userId];
	const kept = Object.entries(choices).slice(-(MAX_USERS - 1));
	try {
		localStorage.setItem(
			CHOICES_KEY,
			JSON.stringify(Object.fromEntries([...kept, [userId, next]])),
		);
	} catch {}
}

export function cloudOnboardingChoice(
	userId: string | null | undefined,
): CloudOnboardingChoice {
	return userId ? (read()[userId] ?? {}) : {};
}

export function dismissCloudOnboarding(
	userId: string | null | undefined,
): void {
	if (userId) update(userId, { dismissed: true });
}

export function markFirstCloudTaskReached(
	userId: string | null | undefined,
): void {
	if (userId) update(userId, { reachedFirstTask: true });
}
