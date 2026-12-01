# PixScale — Cross-Platform Build & Distribution Guide

PixScale is a completely offline **Tauri v2 + Rust + React** desktop application. Once compiled and packaged, the resulting installers require **zero internet connection** and bundle all fonts, icons, and native image codecs locally.

---

## Prerequisites (All Platforms)

1. **Node.js** 20+ (`npm install`)
2. **Rust toolchain** 1.77.2+ (`rustup`, `cargo`)
3. **Tauri v2 CLI**: `npm install -D @tauri-apps/cli@^2` (or `cargo install tauri-cli --version "^2"`)

---

## Running Backend Unit & Integration Tests

```bash
cd src-tauri
cargo test
```

This verifies JPEG/PNG/WebP I/O, transparent PNG-to-JPEG compositing, EXIF orientation, aspect ratio & fit modes, quality curves, invalid/corrupted file handling, path traversal defense, unique filename generation, original-file preservation, large 4K images, and batch processing.

---

## Platform-Specific Packaging

### 1. Windows (`.exe` NSIS & `.msi` WiX)

Prerequisites: Visual Studio C++ Build Tools, WebView2 Runtime (built into Windows 10/11).

```bash
npm install
npx tauri build --bundles nsis,msi
```

Output artifacts:
- `src-tauri/target/release/bundle/nsis/PixScale_1.0.0_x64-setup.exe`
- `src-tauri/target/release/bundle/msi/PixScale_1.0.0_x64_en-US.msi`

### 2. Linux (`.AppImage` & `.deb`)

Prerequisites (Debian/Ubuntu):
```bash
sudo apt update && sudo apt install -y \
  libwebkit2gtk-4.1-dev build-essential curl wget file \
  libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev
```

Build command:
```bash
npm install
npx tauri build --bundles appimage,deb
```

Output artifacts:
- `src-tauri/target/release/bundle/appimage/PixScale_1.0.0_amd64.AppImage`
- `src-tauri/target/release/bundle/deb/PixScale_1.0.0_amd64.deb`

### 3. macOS (`.dmg` for Apple Silicon & Intel)

Prerequisites: Xcode Command Line Tools (`xcode-select --install`).

Install both Rust targets:
```bash
rustup target add aarch64-apple-darwin x86_64-apple-darwin
```

**Apple Silicon (`arm64`) `.dmg`:**
```bash
npx tauri build --target aarch64-apple-darwin --bundles dmg
```
Output: `src-tauri/target/aarch64-apple-darwin/release/bundle/dmg/PixScale_1.0.0_aarch64.dmg`

**Intel (`x86_64`) `.dmg`:**
```bash
npx tauri build --target x86_64-apple-darwin --bundles dmg
```
Output: `src-tauri/target/x86_64-apple-darwin/release/bundle/dmg/PixScale_1.0.0_x86_64.dmg`

**Universal macOS binary (optional):**
```bash
npx tauri build --target universal-apple-darwin --bundles dmg
```
