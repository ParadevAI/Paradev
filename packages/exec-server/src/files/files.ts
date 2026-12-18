import { mkdir, open, readdir, stat, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, normalize } from "node:path";
import { ExecError } from "../errors";
import { MAX_READ_BYTES } from "../protocol";

const READ_CHUNK_BYTES = 1024 * 1024;

export type FileMetadata =
	| { exists: false }
	| {
			exists: true;
			isFile: boolean;
			isDirectory: boolean;
			size: number;
			mtimeMs: number;
	  };

export function absolutePath(input: string): string {
	const trimmed = input.trim();
	if (trimmed === "~" || trimmed.startsWith("~/")) {
		return normalize(join(homedir(), trimmed.slice(1)));
	}
	if (!isAbsolute(trimmed)) {
		throw new ExecError("BAD_REQUEST", "Path must be absolute.");
	}
	return normalize(trimmed);
}

const ERRNO_CODES: Record<string, ExecError["code"]> = {
	ENOENT: "NOT_FOUND",
	EISDIR: "BAD_REQUEST",
	ENOTDIR: "BAD_REQUEST",
	EACCES: "FORBIDDEN",
	EPERM: "FORBIDDEN",
};

async function withErrno<T>(fn: () => Promise<T>): Promise<T> {
	try {
		return await fn();
	} catch (error) {
		const code = ERRNO_CODES[(error as NodeJS.ErrnoException).code ?? ""];
		if (code) throw new ExecError(code, (error as Error).message);
		throw error;
	}
}

export function readFileAt(input: {
	path: string;
	maxBytes?: number;
}): Promise<{ base64: string; size: number }> {
	return withErrno(async () => {
		const path = absolutePath(input.path);
		const info = await stat(path);
		const limit = input.maxBytes ?? MAX_READ_BYTES;
		if (info.size > limit) {
			throw new ExecError(
				"PAYLOAD_TOO_LARGE",
				`${path} is ${info.size} bytes, over the ${limit} byte limit.`,
			);
		}
		const bytes = await readAtMost(path, limit + 1);
		if (bytes.length > limit) {
			throw new ExecError(
				"PAYLOAD_TOO_LARGE",
				`${path} is over the ${limit} byte limit.`,
			);
		}
		return { base64: bytes.toString("base64"), size: bytes.length };
	});
}

async function readAtMost(path: string, max: number): Promise<Buffer> {
	const handle = await open(path, "r");
	try {
		const chunks: Buffer[] = [];
		let size = 0;
		while (size < max) {
			const chunk = Buffer.alloc(Math.min(READ_CHUNK_BYTES, max - size));
			const { bytesRead } = await handle.read(chunk, 0, chunk.length, null);
			if (bytesRead === 0) break;
			chunks.push(chunk.subarray(0, bytesRead));
			size += bytesRead;
		}
		return Buffer.concat(chunks);
	} finally {
		await handle.close();
	}
}

export function writeFileAt(input: {
	path: string;
	base64: string;
	createParents?: boolean;
}): Promise<{ size: number }> {
	return withErrno(async () => {
		const path = absolutePath(input.path);
		if (input.createParents ?? true)
			await mkdir(dirname(path), { recursive: true });
		const bytes = Buffer.from(input.base64, "base64");
		await writeFile(path, bytes);
		return { size: bytes.length };
	});
}

export function createDirectoryAt(input: {
	path: string;
}): Promise<{ ok: true }> {
	return withErrno(async () => {
		await mkdir(absolutePath(input.path), { recursive: true });
		return { ok: true as const };
	});
}

export async function getMetadataAt(input: {
	path: string;
}): Promise<FileMetadata> {
	try {
		const info = await stat(absolutePath(input.path));
		return {
			exists: true,
			isFile: info.isFile(),
			isDirectory: info.isDirectory(),
			size: info.size,
			mtimeMs: info.mtimeMs,
		};
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === "ENOENT") {
			return { exists: false };
		}
		throw error;
	}
}

export function readDirectoryAt(input: {
	path: string;
}): Promise<Array<{ name: string; isDirectory: boolean }>> {
	return withErrno(async () => {
		const entries = await readdir(absolutePath(input.path), {
			withFileTypes: true,
		});
		return entries.map((entry) => ({
			name: entry.name,
			isDirectory: entry.isDirectory(),
		}));
	});
}
