import { mcpNamespace } from "../appServer/index.ts";

export interface AppListing {
	name: string;
	displayName: string;
	description: string;
	/** The accounts its tools act as (`me@x.com`; with several, `me@x.com (ca_1)`, the id saying which to pass). */
	accounts?: string[];
}

/**
 * The Dev's connected apps, for the system prompt: what each is and the accounts it acts as, so the model can tell
 * several of one app apart and say which it means.
 */
export function appsPrompt(apps: AppListing[]) {
	if (!apps.length) return [];
	const lines = apps.flatMap((app) => {
		const accounts = app.accounts?.length
			? [`  - Connected accounts: ${app.accounts.join(", ")}`]
			: [];
		return [
			`- ${app.displayName} (\`${app.name}\`, tools \`mcp__${mcpNamespace(app.name)}__*\`): ${app.description}`,
			...accounts,
		];
	});
	return [`## Your connected apps\n\n${lines.join("\n")}`];
}
