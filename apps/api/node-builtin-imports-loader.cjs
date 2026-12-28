// pi reaches node:fs, node:os and node:path through import(expression). The bundler turns that into a
// rejected promise at load, and Vercel ends the instance on an unhandled rejection.
module.exports = function nodeBuiltinImports(source) {
	return source.replace(
		/dynamicImport\(NODE_(FS|OS|PATH)_SPECIFIER\)/g,
		(_, name) => `import("node:${name.toLowerCase()}")`,
	);
};
