interface LocatedFile {
	resolvedPath: string;
	isDirectory: boolean;
}

export interface FileLocator {
	stat: (path: string) => Promise<LocatedFile | null>;
	/** The file a shortened path most plausibly means. */
	resolveFile: (reference: string) => Promise<{ resolvedPath: string } | null>;
}

/** Finds the file an agent named, as desktop does. */
export async function locateWorkspaceFile(
	reference: string,
	host: FileLocator,
): Promise<LocatedFile | null> {
	const exact = await host.stat(reference);
	if (exact) return exact;
	const file = await host.resolveFile(reference).catch(() => null);
	return file ? { resolvedPath: file.resolvedPath, isDirectory: false } : null;
}
