import { writeFileSync } from "node:fs";
import { ACCEPTED_PROTOCOL_SCHEMES } from "@superset/shared/constants";
import pkg from "../../package.json";
import { LINUX_LIBC_FLOOR } from "../linux-libc-floor";

export const archDependencies = [
	"alsa-lib",
	"at-spi2-core",
	"git",
	"glibc",
	"gtk3",
	"hicolor-icon-theme",
	"libcups",
	"libdrm",
	"libnotify",
	"libsecret",
	"libxkbcommon",
	"libxkbfile",
	"libxss",
	"libxtst",
	"mesa",
	"nss",
	"xdg-utils",
];

// Fedora and openSUSE provide the same library names under different package names.
const rpmDependencies = [
	"git",
	"xdg-utils",
	`glibc >= ${LINUX_LIBC_FLOOR.GLIBC}`,
	`libstdc++.so.6(GLIBCXX_${LINUX_LIBC_FLOOR.GLIBCXX})(64bit)`,
	...[
		"libasound.so.2",
		"libatspi.so.0",
		"libcups.so.2",
		"libdrm.so.2",
		"libgbm.so.1",
		"libgtk-3.so.0",
		"libnotify.so.4",
		"libnss3.so",
		"libsecret-1.so.0",
		"libxkbcommon.so.0",
		"libxkbfile.so.1",
		"libXss.so.1",
		"libXtst.so.6",
	].map((library) => `${library}()(64bit)`),
];

const maintainer = "Paradev <support@paradev.com>";
const iconSizes = [16, 32, 48, 64, 128, 256, 512, 1024];

export function packageConfig(version: string, arch: string, workDir: string) {
	if (!/^\d+\.\d+\.\d+(-canary\.\d+)?$/.test(version)) {
		throw new Error(`Unsupported desktop release: ${version}`);
	}
	const canary = version.includes("-canary.");
	const name = canary ? "paradev-canary" : "paradev";
	const desktopId = canary
		? "com.superset.desktop.canary"
		: "com.superset.desktop";
	const executable = `/usr/bin/${name}-desktop`;
	const desktop = `[Desktop Entry]
Type=Application
Name=${pkg.productName}${canary ? " Canary" : ""}
Comment=${pkg.description}
Exec=${executable} %U
Icon=${desktopId}
StartupWMClass=${desktopId}
Categories=Development;IDE;
MimeType=${ACCEPTED_PROTOCOL_SCHEMES.map((scheme) => `x-scheme-handler/${scheme};`).join("")}
Terminal=false
Actions=new-window;

[Desktop Action new-window]
Name=New Window
Exec=${executable} --new-window
`;
	const common = {
		arch,
		version: version.replace("-canary.", ".canary."),
		version_schema: "none",
		release: "1",
		maintainer,
		description: pkg.description,
		homepage: "https://paradev.com",
		license: "MIT",
		disable_globbing: true,
		contents: [
			{ type: "tree", src: `${workDir}/app`, dst: `/opt/${name}` },
			{ type: "symlink", src: `/opt/${name}/superset`, dst: executable },
			{
				src: `${workDir}/launcher.desktop`,
				dst: `/usr/share/applications/${desktopId}.desktop`,
			},
			...iconSizes.map((size) => ({
				src: `${workDir}/${size}.png`,
				dst: `/usr/share/icons/hicolor/${size}x${size}/apps/${desktopId}.png`,
			})),
			{ src: "../../LICENSE.md", dst: `/usr/share/licenses/${name}/LICENSE` },
		],
	};
	return {
		desktop,
		icon: `${pkg.resources}/build/icons/icon${canary ? "-canary" : ""}.png`,
		rpm: {
			...common,
			name,
			depends: rpmDependencies,
			rpm: { compression: "zstd", buildhost: "paradev.com" },
		},
		archlinux: {
			...common,
			name: `${name}-bin`,
			depends: archDependencies,
			provides: [name],
			conflicts: [name],
			archlinux: { packager: maintainer },
		},
	};
}

if (import.meta.main) {
	const [workDir, arch] = process.argv.slice(2);
	const config = packageConfig(pkg.version, arch, workDir);
	writeFileSync(`${workDir}/launcher.desktop`, config.desktop);
	for (const size of iconSizes) {
		await new Bun.Image(config.icon)
			.resize(size)
			.write(`${workDir}/${size}.png`);
	}
	for (const target of ["rpm", "archlinux"] as const) {
		writeFileSync(`${workDir}/${target}.json`, JSON.stringify(config[target]));
	}
}
