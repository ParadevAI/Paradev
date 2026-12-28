/** A voice a Dev may speak in: one of ElevenLabs' own Voice Library voices, by its public id. */
export interface DevVoice {
	id: string;
	name: string;
	/** How it sounds, then its style or accent, from ElevenLabs' own name for it: "Warm, soft · Guide". */
	description: string;
	/** The premade voice it stands in for, which ElevenLabs expires on December 31, 2026. A Dev may still have it stored. */
	replaces?: string;
}

/**
 * The voices people pick from, in the order shown. Voice Library ones, which need a paid ElevenLabs plan over the
 * API; a Dev with none chosen (null) speaks in the server's default (`ELEVENLABS_VOICE_ID`). Ids are stored, so to swap
 * one, keep the old id in `replaces` and speak in `devVoice(stored).id`.
 */
export const DEV_VOICES: readonly DevVoice[] = [
	{
		id: "OZ0L6eISlOejga3XjDFt",
		name: "Talia",
		description: "Warm, soft · Guide",
		replaces: "EXAVITQu4vr4xnSDxMaL",
	},
	{
		id: "BFd5oBc2DDna33pSi4Gf",
		name: "Alicia",
		description: "Polished · Global anchor",
		replaces: "Xb7hH8MSUJpSbSDYk0k2",
	},
	{
		id: "22N9cF8z0o7y23njdyaY",
		name: "Florence",
		description: "Atmospheric · Storyteller",
		replaces: "pFZP5JQG7iQjIQuC4Bku",
	},
	{
		id: "QtY3JBOUKEB5xzrRfOKc",
		name: "Maisie",
		description: "Friendly, casual · Neighbor",
		replaces: "XrExE9yKIg1WjnnlVkGX",
	},
	{
		id: "WQP7cQUF5aAS6Axh5yaa",
		name: "Elara",
		description: "Crisp, pro · Narrator",
		replaces: "FGY2WhTYpPnrIDTdsKH5",
	},
	{
		id: "dvbL7qkNGZY1IqPGZAjM",
		name: "Elowen",
		description: "Upbeat, modern · Narrator",
		replaces: "SAz9YHcvj6GT2YYXdXww",
	},
	{
		id: "fnYMz3F5gMEDGMWcH1ex",
		name: "Finley",
		description: "Articulate · Anchor",
		replaces: "onwK4e9ZLuTAKqWW03F9",
	},
	{
		id: "8dEUmyPMdDdK91vboYih",
		name: "Sawyer",
		description: "Midnight · Storyteller",
		replaces: "nPczCjzI2devNBz1zQrb",
	},
	{
		id: "jSuBIjxMKhqIfb0wCK1F",
		name: "Baxter",
		description: "Dry, calm · Australian",
		replaces: "IKne3meq5aSn9XLyUdCD",
	},
	{
		id: "7QN34D2r3hCNwbOYIeK0",
		name: "Warren",
		description: "Effortless · Cool",
		replaces: "bIHbv24MWmeRgasZH58o",
	},
];

/** True for a listed voice and for one it replaces, so send `devVoice(value).id` to ElevenLabs, never the raw value. */
export function isDevVoiceId(value: unknown): value is string {
	return typeof value === "string" && devVoice(value) !== undefined;
}

/** A Dev's chosen voice, or its replacement if it expired; undefined for the default (null) or one no longer offered. */
export const devVoice = (
	id: string | null | undefined,
): DevVoice | undefined =>
	id ? DEV_VOICES.find((v) => v.id === id || v.replaces === id) : undefined;

/** What a voice's preview says, in the Dev's name. */
export const voicePreviewText = (devName: string) =>
	`Hi, I'm ${devName.trim() || "Dev"}. This is how I sound.`;
