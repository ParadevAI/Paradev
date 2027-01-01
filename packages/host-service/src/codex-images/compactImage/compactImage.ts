import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, extname, join } from "node:path";

/** The limits Claude Code 2.1.358 uses for an image it opens. */
const MAX_EDGE_PX = 2000;
const MAX_BYTES = 512_000;
const TOP_JPEG_QUALITY = 90;

const EXTENSIONS = { jpeg: "jpg", png: "png", webp: "webp" } as const;
type ImageFormat = keyof typeof EXTENSIONS;

function isImageFormat(format: string): format is ImageFormat {
	return format in EXTENSIONS;
}

export type CompactImage = {
	path: string;
	bytes: Buffer;
	mimeType: `image/${ImageFormat}`;
};

const COPIES_DIR_PREFIX = "paradev-images-";
/** Leaves room for the hash: a file name can have 255 bytes. */
const MAX_NAME_LENGTH = 60;
const COPY_MAX_AGE_MS = 24 * 60 * 60 * 1000;

let copiesDir: Promise<string> | undefined;
const originals = new Map<string, string>();

export function originalImagePath(copy: string): string | undefined {
	return originals.get(copy);
}

/** Codex reads a copy when the turn starts, so an old one is not needed again. */
async function removeOld(dir: string, prefix = ""): Promise<void> {
	const names = await readdir(dir);
	await Promise.allSettled(
		names
			.filter((name) => name.startsWith(prefix))
			.map(async (name) => {
				const path = join(dir, name);
				const { mtimeMs } = await stat(path);
				if (Date.now() - mtimeMs < COPY_MAX_AGE_MS) return;
				await rm(path, { recursive: true, force: true });
				originals.delete(path);
			}),
	);
}

async function createCopiesDir(): Promise<string> {
	await removeOld(tmpdir(), COPIES_DIR_PREFIX).catch(() => {});
	return mkdtemp(join(tmpdir(), COPIES_DIR_PREFIX));
}

async function writeCopy(
	original: string,
	bytes: Buffer,
	format: ImageFormat,
): Promise<CompactImage> {
	copiesDir ??= createCopiesDir().catch((error) => {
		copiesDir = undefined;
		throw error;
	});
	const dir = await copiesDir;
	// The system can empty its temporary folder while this process runs.
	await mkdir(dir, { recursive: true, mode: 0o700 });
	await removeOld(dir);
	const hash = createHash("sha256")
		.update(original)
		.update(bytes)
		.digest("hex")
		.slice(0, 12);
	const name = basename(original, extname(original)).slice(0, MAX_NAME_LENGTH);
	const copy = join(dir, `${name}-${hash}.${EXTENSIONS[format]}`);
	await writeFile(copy, bytes, { mode: 0o600 });
	originals.set(copy, original);
	return { path: copy, bytes, mimeType: `image/${format}` };
}

/** The best JPEG that is not over the limit, or the smallest one there is. */
async function bestJpeg(
	encode: (quality: number) => Promise<Buffer>,
): Promise<Buffer> {
	let best = await encode(TOP_JPEG_QUALITY);
	if (best.length <= MAX_BYTES) return best;
	let low = 1;
	let high = TOP_JPEG_QUALITY - 1;
	while (low <= high) {
		const quality = Math.floor((low + high) / 2);
		const bytes = await encode(quality);
		const fits = bytes.length <= MAX_BYTES;
		if (fits || bytes.length < best.length) best = bytes;
		if (fits) low = quality + 1;
		else high = quality - 1;
	}
	return best;
}

/**
 * A smaller copy of a large image, or null to send the original. Codex sends
 * every image again on each turn, at the size it was given.
 */
export async function compactImage(path: string): Promise<CompactImage | null> {
	const { size } = await stat(path);
	const { default: sharp } = await import("sharp");
	const { format, pages = 1, width, height } = await sharp(path).metadata();
	if (!isImageFormat(format) || pages > 1) return null;
	const isOverEdge = Math.max(width, height) > MAX_EDGE_PX;
	if (!isOverEdge && size <= MAX_BYTES) return null;

	const { data, info } = await sharp(path)
		.autoOrient()
		.resize(MAX_EDGE_PX, MAX_EDGE_PX, {
			fit: "inside",
			withoutEnlargement: true,
		})
		.raw()
		.toBuffer({ resolveWithObject: true });
	const pixels = () => sharp(data, { raw: info });

	if (isOverEdge) {
		const resized = await pixels().toFormat(format).toBuffer();
		if (resized.length <= MAX_BYTES) return writeCopy(path, resized, format);
	}
	const jpeg = await bestJpeg((quality) =>
		pixels().flatten({ background: "#000" }).jpeg({ quality }).toBuffer(),
	);
	return writeCopy(path, jpeg, "jpeg");
}
