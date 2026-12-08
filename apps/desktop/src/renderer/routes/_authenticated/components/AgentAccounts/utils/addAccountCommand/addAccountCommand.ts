import { apiBillingLoginCommand } from "../apiBilling";

/** Signs a new Claude profile folder into API billing. */
export function addAccountCommand(slug: string): string {
	const dir = `"$HOME/.claude-${slug}"`;
	return `mkdir -p ${dir} && ${apiBillingLoginCommand("claude", dir)}`;
}
