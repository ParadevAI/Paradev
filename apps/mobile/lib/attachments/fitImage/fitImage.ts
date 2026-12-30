import {
	MAX_AGENT_IMAGE_BYTES,
	MAX_AGENT_IMAGE_EDGE,
} from "@superset/shared/attachment-limits";
import {
	ImageManipulator,
	type ImageManipulatorContext,
	SaveFormat,
} from "expo-image-manipulator";
import { Image } from "react-native";
import type {
	AttachmentCandidate,
	PromptInputAttachmentInput,
} from "@/components/ai-elements/prompt-input";
import {
	attachmentSize,
	discardAttachmentFile,
} from "@/lib/attachments/attachmentFile";
import { encodeWithinBytes, fitWithinEdge, type ImageSize } from "./fitSize";

export type FitImageFormat = "jpeg" | "png";

const JPEG_QUALITY = 0.85;
const DECODE_BOUNDS = {
	maxWidth: MAX_AGENT_IMAGE_EDGE,
	maxHeight: MAX_AGENT_IMAGE_EDGE,
};
const KEPT_FORMATS: Record<string, FitImageFormat> = {
	"image/jpeg": "jpeg",
	"image/png": "png",
};
/** Formats the agent API rejects. */
const CONVERTED_TYPES = new Set(["image/heic", "image/heif", "image/tiff"]);

// One decode at a time: a batch of camera photos decoded together can run the
// app out of memory.
let queue: Promise<unknown> = Promise.resolve();

export interface FittedImage {
	uri: string;
	format: FitImageFormat;
}

/**
 * Renders the image inside the agent's edge and byte caps. The render carries
 * no EXIF. A PNG that is over the byte cap at full size comes back as a JPEG:
 * it is a photograph, and shrinking it to fit would cost far more detail.
 * Rejects when the image cannot be decoded.
 */
export function fitImage(
	uri: string,
	format: FitImageFormat,
): Promise<FittedImage> {
	const fitted = queue.then(() => render(uri, format));
	queue = fitted.catch(() => {});
	return fitted;
}

/** The attachment fields a fitted image replaces. */
export function fittedFields(name: string | undefined, fitted: FittedImage) {
	const png = fitted.format === "png";
	return {
		mediaType: png ? "image/png" : "image/jpeg",
		name: png ? name : name?.replace(/\.[^.]+$/, ".jpg"),
		size: undefined,
		uri: fitted.uri,
	};
}

/**
 * Fits a JPEG or PNG that is over the caps and turns a format the agent
 * cannot read into a JPEG. Anything else comes back as it is: a source that
 * arrives small and readable keeps its own bytes.
 */
export async function fitOversizedImage(
	item: PromptInputAttachmentInput,
): Promise<PromptInputAttachmentInput> {
	const mediaType = item.mediaType ?? "";
	try {
		if (CONVERTED_TYPES.has(mediaType)) {
			return {
				...item,
				...fittedFields(item.name, await fitImage(item.uri, "jpeg")),
			};
		}
		const format = KEPT_FORMATS[mediaType];
		if (!format) return item;
		const bytes = item.size ?? attachmentSize(item.uri);
		const inside =
			bytes <= MAX_AGENT_IMAGE_BYTES &&
			fitWithinEdge(await measure(item.uri)) === null;
		if (inside) return item;
		return {
			...item,
			...fittedFields(item.name, await fitImage(item.uri, format)),
		};
	} catch {
		return item;
	}
}

/** An attachment that `fitOversizedImage` may change, as a tray candidate. */
export function oversizedImageCandidate(
	item: PromptInputAttachmentInput,
): AttachmentCandidate {
	const looked =
		CONVERTED_TYPES.has(item.mediaType ?? "") ||
		(item.mediaType ?? "") in KEPT_FORMATS;
	return looked ? { ...item, prepare: () => fitOversizedImage(item) } : item;
}

async function render(
	uri: string,
	format: FitImageFormat,
): Promise<FittedImage> {
	const source = await renderAndRelease(
		ImageManipulator.manipulate(uri, DECODE_BOUNDS),
	);
	const save = async ({ width, height }: ImageSize, as: FitImageFormat) => {
		const unchanged = width === source.width && height === source.height;
		const image = unchanged
			? source
			: await renderAndRelease(
					ImageManipulator.manipulate(source).resize({ width, height }),
				);
		try {
			const saved = await image.saveAsync({
				compress: JPEG_QUALITY,
				format: as === "png" ? SaveFormat.PNG : SaveFormat.JPEG,
			});
			return { size: attachmentSize(saved.uri), uri: saved.uri };
		} finally {
			if (!unchanged) image.release();
		}
	};
	try {
		// A loader that cannot downsample decodes the full image.
		const size = fitWithinEdge(source) ?? source;
		if (format === "png") {
			const png = await save(size, "png");
			if (png.size <= MAX_AGENT_IMAGE_BYTES) {
				return { format: "png", uri: png.uri };
			}
			discardAttachmentFile(png.uri);
		}
		const jpeg = await encodeWithinBytes(
			size,
			(target) => save(target, "jpeg"),
			(attempt) => discardAttachmentFile(attempt.uri),
		);
		return { format: "jpeg", uri: jpeg.uri };
	} finally {
		source.release();
	}
}

// The context holds its own copy of the bitmap until it is released.
async function renderAndRelease(context: ImageManipulatorContext) {
	try {
		return await context.renderAsync();
	} finally {
		context.release();
	}
}

function measure(uri: string): Promise<ImageSize> {
	return new Promise((resolve, reject) => {
		Image.getSize(uri, (width, height) => resolve({ width, height }), reject);
	});
}
