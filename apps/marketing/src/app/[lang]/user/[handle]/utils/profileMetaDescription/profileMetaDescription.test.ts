import { expect, test } from "bun:test";
import type { ParticipantProfile } from "@/app/[lang]/utils/fetchLeaderboard";
import { profileMetaDescription } from "./profileMetaDescription";

const profile = {
	name: "Ada Lovelace",
	handle: "ada",
	rank: 12,
	total: 4821,
	allTime: { tokens: "1834000000", usd: "2410.55" },
	models: [{}, {}, {}],
} as unknown as ParticipantProfile;

test("profile description states the rank and usage and names Paradev once", () => {
	const description = profileMetaDescription(profile, "en");
	expect(description).toStartWith("Ada Lovelace ranks #12 of ");
	expect(description.length).toBeGreaterThanOrEqual(130);
	expect(description.length).toBeLessThanOrEqual(160);
	expect(description.match(/\bParadev\b/g)).toHaveLength(1);
});
