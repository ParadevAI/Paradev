const BLOCK = 512;

function octal(value: number, width: number): string {
	return `${value.toString(8).padStart(width - 1, "0")}\0`;
}

function splitPath(path: string): { name: string; prefix: string } {
	if (Buffer.byteLength(path) <= 100) return { name: path, prefix: "" };
	for (let at = path.indexOf("/"); at !== -1; at = path.indexOf("/", at + 1)) {
		const prefix = path.slice(0, at);
		const name = path.slice(at + 1);
		if (Buffer.byteLength(prefix) <= 155 && Buffer.byteLength(name) <= 100)
			return { name, prefix };
	}
	throw new Error(`The path ${path} is too long for a tar archive`);
}

function header(path: string, size: number, mode: number): Buffer {
	const block = Buffer.alloc(BLOCK);
	const { name, prefix } = splitPath(path);
	block.write(name, 0);
	block.write(octal(mode, 8), 100);
	block.write(octal(0, 8), 108);
	block.write(octal(0, 8), 116);
	block.write(octal(size, 12), 124);
	block.write(octal(0, 12), 136);
	block.write("        ", 148);
	block.write("0", 156);
	block.write("ustar\0", 257);
	block.write("00", 263);
	block.write(prefix, 345);
	let sum = 0;
	for (const byte of block) sum += byte;
	block.write(`${sum.toString(8).padStart(6, "0")}\0 `, 148);
	return block;
}

/** A ustar archive of regular files, mode 755 for the executable ones and 644 for the rest. */
export function tarArchive(tree: {
	files: ReadonlyMap<string, Uint8Array>;
	executable: ReadonlySet<string>;
}): Buffer {
	const parts: Buffer[] = [];
	for (const [path, data] of [...tree.files].sort(([a], [b]) =>
		a < b ? -1 : a > b ? 1 : 0,
	)) {
		parts.push(
			header(path, data.length, tree.executable.has(path) ? 0o755 : 0o644),
		);
		parts.push(Buffer.from(data));
		const pad = (BLOCK - (data.length % BLOCK)) % BLOCK;
		if (pad) parts.push(Buffer.alloc(pad));
	}
	parts.push(Buffer.alloc(BLOCK * 2));
	return Buffer.concat(parts);
}
