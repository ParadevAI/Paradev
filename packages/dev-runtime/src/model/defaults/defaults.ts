/** pi's provider for the Vercel AI Gateway. */
export const GATEWAY = "vercel-ai-gateway";

export const TIERS = ["fast", "medium", "strong"] as const;
export type Tier = (typeof TIERS)[number];

/** Gateway model ids per tier: the first answers, the rest are fallbacks in order when it fails. */
export type RouterTiers = Record<Tier, string[]>;

export const DEFAULT_MODEL = "anthropic/claude-sonnet-5.5";

export const DEFAULT_TIERS: RouterTiers = {
	fast: ["anthropic/claude-haiku-5.5"],
	medium: ["anthropic/claude-sonnet-5.5"],
	strong: ["anthropic/claude-opus-5.5"],
};
