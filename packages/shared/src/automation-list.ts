export const AUTOMATION_LIST_INCLUDES = ["prompt", "triggers"] as const;

export type AutomationListInclude = (typeof AUTOMATION_LIST_INCLUDES)[number];
