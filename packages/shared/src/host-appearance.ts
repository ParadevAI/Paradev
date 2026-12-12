/** Glyphs a host owner can pick. `prefix` draws the host name's initials. */
export const HOST_ICON_NAMES = [
	"monitor",
	"laptop",
	"server",
	"cloud",
	"cpu",
	"box",
	"prefix",
] as const;

export type HostIconName = (typeof HOST_ICON_NAMES)[number];

export function isHostIconName(value: unknown): value is HostIconName {
	return HOST_ICON_NAMES.includes(value as HostIconName);
}
