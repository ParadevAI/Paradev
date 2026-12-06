import { BOX_GB_MINUTES_FEATURE_ID } from "@superset/shared/billing";

interface AutoTopupEntry {
	featureId: string;
	enabled: boolean;
	threshold: number;
	quantity: number;
}

/** The entry that turns the stored GB-minute top-up off, unchanged otherwise; null when it is not on. */
export function autoTopupOff(
	stored: readonly AutoTopupEntry[] | undefined,
): AutoTopupEntry | null {
	const entry = stored?.find(
		(item) => item.featureId === BOX_GB_MINUTES_FEATURE_ID,
	);
	if (!entry?.enabled) return null;
	return {
		featureId: BOX_GB_MINUTES_FEATURE_ID,
		enabled: false,
		threshold: entry.threshold,
		quantity: entry.quantity,
	};
}
