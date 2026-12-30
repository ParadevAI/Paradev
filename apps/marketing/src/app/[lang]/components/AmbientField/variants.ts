interface GlowSettings {
	kind: "glow";
	seed: number;
	stops: [place: number, color: string][];
	angle: number;
	warp: number;
	grain: number;
	blocks: boolean;
}

interface DotSettings {
	kind: "dots";
	seed: number;
}

export const VARIANTS = {
	dots: { kind: "dots", seed: 5 },
	"dots-agents": { kind: "dots", seed: 8 },
	ember: {
		kind: "glow",
		seed: 1,
		stops: [
			[0, "#1b0b06"],
			[0.35, "#5a1a08"],
			[0.7, "#d8480f"],
			[0.9, "#f7722b"],
			[1, "#ff8a3c"],
		],
		angle: 70,
		warp: 0.34,
		grain: 0.11,
		blocks: true,
	},
	"ember-wide": {
		kind: "glow",
		seed: 2,
		stops: [
			[0, "#22100a"],
			[0.4, "#7a2509"],
			[0.75, "#f05a14"],
			[0.9, "#ff9556"],
			[1, "#ffb27a"],
		],
		angle: 115,
		warp: 0.42,
		grain: 0.11,
		blocks: true,
	},
	ink: {
		kind: "glow",
		seed: 3,
		stops: [
			[0, "#121210"],
			[0.4, "#1d1c19"],
			[0.62, "#6b655a"],
			[0.8, "#2b2925"],
			[1, "#141412"],
		],
		angle: 20,
		warp: 0.5,
		grain: 0.12,
		blocks: false,
	},
} satisfies Record<string, GlowSettings | DotSettings>;

export type AmbientVariant = keyof typeof VARIANTS;
