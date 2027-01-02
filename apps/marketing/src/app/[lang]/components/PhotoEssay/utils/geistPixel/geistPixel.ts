import localFont from "next/font/local";

const geistPixel = localFont({
	src: "./GeistPixel-Square-Latin.woff2",
	weight: "500",
	display: "swap",
});

/** Set `--pixel` on the element. One font pixel is 38/1000 em, so a whole number of screen pixels stays sharp. */
export const PIXEL_TYPE = `${geistPixel.className} text-[length:calc(var(--pixel)*1000/38)] leading-[calc(var(--pixel)*27)]`;

/** Geist Pixel has every letter these languages use. */
export const PIXEL_TYPE_LOCALES: ReadonlySet<string> = new Set([
	"cs",
	"de",
	"en",
	"es",
	"fr",
	"id",
	"it",
	"nl",
	"pl",
	"pt-BR",
	"tr",
]);
