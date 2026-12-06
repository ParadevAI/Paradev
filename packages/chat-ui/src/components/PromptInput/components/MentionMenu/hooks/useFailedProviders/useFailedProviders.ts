import { useEffect, useState } from "react";
import type { MentionSection } from "../../../../hooks/useMentionSources";

// A loading or hidden section keeps its last state, so typing does not
// remove and re-add a failure in the live region.
export function useFailedProviders(
	sections: MentionSection[],
	fallbackName: string,
): { providerId: string; name: string }[] {
	const [failed, setFailed] = useState<{ providerId: string; name: string }[]>(
		[],
	);
	useEffect(() => {
		setFailed((previous) => {
			let next = previous;
			for (const section of sections) {
				if (section.isLoading) continue;
				const known = next.some(
					(entry) => entry.providerId === section.providerId,
				);
				if (section.error != null && !known) {
					next = [
						...next,
						{
							providerId: section.providerId,
							name: section.title || fallbackName,
						},
					];
				} else if (section.error == null && known) {
					next = next.filter(
						(entry) => entry.providerId !== section.providerId,
					);
				}
			}
			return next;
		});
	}, [sections, fallbackName]);
	return failed;
}
