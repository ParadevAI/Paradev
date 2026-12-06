import { GB_HOUR_PURCHASE_PRESETS } from "@superset/shared/billing";

export const PRESET_GB_HOURS = GB_HOUR_PURCHASE_PRESETS;
export const THRESHOLDS_GB_HOURS = [50, 100, 250, 500, 1000];
export const DEFAULT_TOPUP = { thresholdGbHours: 100, gbHours: 1000 };
export const PRICE_FORMAT = {
	minimumFractionDigits: 0,
	maximumFractionDigits: 2,
};
