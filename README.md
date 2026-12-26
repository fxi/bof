# bof

Choose the frames you want to keep. Open a folder, compare photos with the arrow keys, and transfer the originals together with their companion files. bof runs locally on macOS, Windows and Linux. No account or network connection is required to sort photos.

[Try the demo](https://fxi.io/bof/) · [Desktop releases](https://github.com/fxi/bof/releases)

The demo uses 12 camera previews from a wildlife shoot. Try the three flight frames first. Your picks stay in memory until you reset or reload. **Review** shows what a transfer would include. The demo never opens a folder or changes your files.

## Choose photos

Click **Source** to open a folder. The left gallery starts on the latest capture date. Browse while indexing continues. Dates initially use file modification times and update when capture metadata is available. A range includes the chosen date and counts back from it. **Selected** keeps picks from every date.

| Shortcut | Action |
| --- | --- |
| ↓ / ↑ | Next / previous photo |
| → | Select and advance |
| ← | Remove from selection |
| Enter or double-click a thumbnail | Toggle selection |
| Tab | Switch galleries on desktop |
| ⌘ Z or Ctrl Z | Undo a selection change |
| Scroll or double-click the preview | Zoom at the pointer |
| Drag a zoomed photo | Pan |
| F / Esc | Expand / fit and return |
| ⌘ O or Ctrl O | Choose a source folder on desktop |
| ? | Show help |

The desktop app remembers the last source and your selections in a local SQLite database under the application ID `io.fxi.bof`. This is a fresh catalog. It leaves older applications' catalogs untouched. You can also launch the executable with a folder argument.

```sh
bof ~/Pictures/Session
```

On macOS, after installing in Applications, add the following function to your shell profile if you want a terminal shortcut.

```sh
bof() { /Applications/bof.app/Contents/MacOS/bof "$@"; }
```

For RAW files, bof first requests a camera JPEG, then tries a paired JPEG, then a half-resolution LibRaw rendering. Zoom detail depends on the available preview. Other image formats depend on the operating system's WebView codecs.

## Transfer originals

Choose **Target**, then **Copy** or **Move**. All selected groups go into one directory. For example, selecting one frame can transfer a CR3, JPEG and XMP together. Existing destinations and duplicate filenames stop the transfer before it begins.

**Move removes originals after confirmation.** On macOS, bof uses an exclusive rename when possible. Otherwise it verifies the copied bytes with SHA-256 before deleting the source. Transfers can stop partway through a batch. Keep a backup, keep both volumes mounted and check the destination before disconnecting. Undo changes selections only.

## Build from source

Use Node 24 and npm. For desktop, also install stable Rust, a C++17 compiler, curl, tar and the [Tauri 2 prerequisites](https://v2.tauri.app/start/prerequisites/). Run commands from the repository root.

```sh
npm ci
npm run dev
npm run build
```

The native scripts fetch the [LibRaw 0.22.3 source archive](https://www.libraw.org/data/LibRaw-0.22.3.tar.gz), verify its SHA-256 digest and extract it under `.build/deps`. The executable and bundles are under `src-tauri/target/release`. Use `npm run build -- --bundles app,dmg` to explicitly select the macOS outputs.

The website needs only Node and npm. After `npm ci`, run `npm run site:dev` and open [localhost:5199/bof/](http://localhost:5199/bof/). Run `npm run site:build` for static output in `site/dist`.

| Directory | Responsibility |
| --- | --- |
| `ui/` | Shared culling workspace, navigation, virtual galleries and zoom |
| `desktop/` | Tauri adapter, image workers, local folders and transfer controls |
| `src-tauri/` | Rust commands, scanner, catalog, LibRaw bridge and verified transfers |
| `site/` | Product page, sample adapter, photo manifest and public assets |
| `tests/` | Playwright desktop and site scenarios |

## Test

```sh
npx playwright install chromium firefox webkit
npm test
npm run test:native
```

Desktop UI tests simulate the Tauri bridge. Site tests run the production build under `/bof/` in all three browsers. Native tests use temporary directories. To check an actual camera JPEG, set `BOF_TEST_RAW` to the path of a RAW file with an embedded JPEG and run `npm run test:native -- camera_preview -- --ignored`.

## Release

Pushes to main run checks and deploy the product page through GitHub Pages. The Desktop workflow can build installers manually. A version tag such as `v0.3.0` builds both Mac architectures, Windows NSIS, Linux AppImage and Debian packages. Update npm, Cargo and Tauri versions and the lockfiles together before tagging.

After the matrix succeeds, CI prepares a draft with the installers, checksums and notices. These builds are unsigned and macOS builds are unnotarized. Review the packages before publishing. Publishing triggers a Pages rebuild with links to the latest public assets.

## Credits and licenses

- Original code © 2026 fxi, [MIT](LICENSE).
- Wildlife photos and thumbnails © 2026 [fxi](https://fxi.io/), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). See [photo credits](site/public/photos/LICENSE.txt).
- LibRaw uses [CDDL 1.0](src-tauri/licenses/LICENSE.CDDL). See [copyright notices](src-tauri/licenses/COPYRIGHT) and the source archive linked above. Other dependencies retain their own licenses. See the [frontend notices](src-tauri/licenses/NOTICES.txt).
