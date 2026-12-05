# Desktop build and release

The [Desktop release workflow](../.github/workflows/release.yml) builds Windows x64 and macOS arm64 from the selected default-branch commit. By default, a manual run produces test artifacts. Select **Publish both packages** to also create the version tag and GitHub Release. The publish job requires both platform builds and records SHA-256 checksums.

- **Windows x64** uses a Microsoft Rust target and the Tauri 2.13.0 CLI to package an NSIS installer. The encoder and decoder are built separately in a native MSYS2 UCRT64 environment. Microsoft Edge WebView2 is the application host.
- **macOS Apple silicon** uses the locked Rust toolchain and `python3 scripts/package-studio-macos.py` to create an ad-hoc-signed application ZIP. The packager checks the 1× and 2× icon representations with Apple's `iconutil` and declares the icon resource in the app bundle. Set `AUDIVREN_PACKAGE_DIR` to select the output directory. [Apple bundle icon metadata](https://developer.apple.com/library/archive/documentation/General/Reference/InfoPlistKeyReference/Articles/CoreFoundationKeys.html)

Before either build, install the locked workspace and run the Rust and media toolchain setup. Review the [MiSans license](../apps/studio-ui/fonts/MiSans-License.pdf). The initial Studio build fetches the locked original font packages. If you already have the original Xiaomi ZIPs, cache verified copies with:

    python3 scripts/prepare-studio-fonts.py --archives /path/to/xiaomi-zips

The Desktop release workflow runs a native Opus round trip on each platform before packaging. The Windows installer is unsigned and the macOS archive is not notarized. [Open verification gates](RELEASE_CHECKLIST.md)
