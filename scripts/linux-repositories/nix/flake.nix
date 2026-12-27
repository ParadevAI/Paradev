{
  description = "Paradev desktop";
  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-26.05";

  outputs = { nixpkgs, ... }:
    let
      release = builtins.fromJSON (builtins.readFile ./release.json);
    in {
      packages = nixpkgs.lib.genAttrs (builtins.attrNames release.sources) (system:
        let
          pkgs = nixpkgs.legacyPackages.${system};
          inherit (release) name version;
          package = pkgs.stdenv.mkDerivation {
            pname = name;
            inherit version;
            src = pkgs.fetchurl release.sources.${system};
            nativeBuildInputs = with pkgs; [ autoPatchelfHook libarchive wrapGAppsHook3 ];
            buildInputs = with pkgs; [
              alsa-lib at-spi2-core cairo cups dbus expat glib gtk3 libgbm libnotify
              libsecret libx11 libxcb libxcomposite libxdamage libxext libxfixes
              libxkbcommon libxkbfile libxrandr nspr nss pango stdenv.cc.cc.lib udev
            ];
            preFixup = ''
              gappsWrapperArgs+=(--suffix PATH : "${pkgs.lib.makeBinPath [ pkgs.gitMinimal pkgs.xdg-utils ]}")
            '';
            # A global RPATH breaks the bundled ARM64 Bun executables. Only Electron loads these libraries.
            dontAutoPatchelf = true;
            postFixup = ''
              autoPatchelf "$out"
              patchelf --add-rpath "${pkgs.lib.makeLibraryPath (with pkgs; [ libsecret libnotify libglvnd wayland ])}" \
                "$out/lib/${name}/superset"
            '';
            # The bundled node module prebuilds include unused musl variants.
            autoPatchelfIgnoreMissingDeps = [ "libc.musl-*.so.1" ];
            dontStrip = true;
            dontUnpack = true;
            installPhase = ''
              runHook preInstall
              mkdir -p "$out"/{bin,lib}
              bsdtar -xf "$src" opt usr/share
              mv opt/${name} "$out/lib/"
              mv usr/share "$out/"
              echo nix > "$out/lib/${name}/resources/package-type"
              ln -s "$out/lib/${name}/superset" "$out/bin/${name}-desktop"
              substituteInPlace "$out/share/applications/"*.desktop \
                --replace-fail /usr/bin/${name}-desktop "$out/bin/${name}-desktop"
              runHook postInstall
            '';
            doInstallCheck = true;
            installCheckPhase = ''
              export HOME="$TMPDIR"
              ELECTRON_RUN_AS_NODE=1 "$out/bin/${name}-desktop" --version
              "$out/lib/${name}/resources/resources/bin/superset" --version
              "$out/lib/${name}/resources/resources/bin/pdev/pdev" --version
            '';
            meta = {
              mainProgram = "${name}-desktop";
              license = pkgs.lib.licenses.mit;
              platforms = builtins.attrNames release.sources;
            };
          };
        in { default = package; ${name} = package; });
    };
}
