// biome-ignore-all lint/suspicious/noTemplateCurlyInString: ${executable} and ${sanitizedProductName} are electron-builder template placeholders
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { DebOptions } from "electron-builder";

const UPSTREAM_APPARMOR_TARGET = "/etc/apparmor.d/${executable}";
const INSTALLED_EXECUTABLE = "/opt/${sanitizedProductName}/${executable}";

export interface DebPackageIdentity {
	packageName: string;
	legacyPackageName: string;
	launcherName: string;
	installDirAlias: string;
}

function upstreamTemplatesDir(): string {
	const builderRequire = createRequire(
		createRequire(import.meta.url).resolve("electron-builder"),
	);
	return dirname(
		builderRequire.resolve("app-builder-lib/templates/linux/after-install.tpl"),
	);
}

function readUpstreamTemplate(templatesDir: string, name: string): string {
	const template = readFileSync(join(templatesDir, name), "utf8");
	if (!template.includes(UPSTREAM_APPARMOR_TARGET)) {
		throw new Error(
			`${name} no longer installs the AppArmor profile at ${UPSTREAM_APPARMOR_TARGET}; review linux-deb-package.ts against the new electron-builder template.`,
		);
	}
	return template;
}

// The legacy package's postrm deletes /etc/apparmor.d/<executable> when it is
// purged, which can happen long after this package took over.
export function debMaintainerScripts(
	identity: DebPackageIdentity,
	templatesDir = upstreamTemplatesDir(),
): { afterInstall: string; afterRemove: string } {
	const { packageName, launcherName, installDirAlias } = identity;
	const apparmorTarget = `/etc/apparmor.d/${packageName}`;
	const launcher = `/usr/bin/${launcherName}`;
	const alias = `/opt/${installDirAlias}`;

	const afterInstall = `${readUpstreamTemplate(
		templatesDir,
		"after-install.tpl",
	)
		.replaceAll(UPSTREAM_APPARMOR_TARGET, apparmorTarget)
		.trimEnd()}

ln -sfn '${INSTALLED_EXECUTABLE}' '${launcher}'
if [ ! -e '${alias}' ] || [ -L '${alias}' ]; then
    ln -sfn '\${sanitizedProductName}' '${alias}'
fi
`;
	const afterRemove = `${readUpstreamTemplate(templatesDir, "after-remove.tpl")
		.replaceAll(UPSTREAM_APPARMOR_TARGET, apparmorTarget)
		.trimEnd()}

rm -f '${launcher}'
if [ -L '${alias}' ]; then
    rm -f '${alias}'
fi
`;
	return { afterInstall, afterRemove };
}

export function debPackageOptions(
	identity: DebPackageIdentity,
): Pick<DebOptions, "packageName" | "fpm" | "afterInstall" | "afterRemove"> {
	const scripts = debMaintainerScripts(identity);
	const dir = mkdtempSync(join(tmpdir(), `${identity.packageName}-deb-`));
	const afterInstall = join(dir, "after-install.tpl");
	const afterRemove = join(dir, "after-remove.tpl");
	writeFileSync(afterInstall, scripts.afterInstall);
	writeFileSync(afterRemove, scripts.afterRemove);
	const legacy = identity.legacyPackageName;
	return {
		packageName: identity.packageName,
		fpm: ["--provides", legacy, "--conflicts", legacy, "--replaces", legacy],
		afterInstall,
		afterRemove,
	};
}
