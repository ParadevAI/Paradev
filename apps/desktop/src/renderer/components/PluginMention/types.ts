export interface PluginMentionOption {
	/** Manifest name; doubles as the handle the agent receives (`@linear`). */
	name: string;
	marketplace?: string;
	displayName: string;
	description: string;
}
