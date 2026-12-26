# Desktop benchmark

This local macOS test drives an instrumented release build of bof. The [published readings](../../site/benchmark.json) use the desktop WebView and the native scanner. The website demo uses static JPEG files and has no role in the measurements.

## Run it

1. Install the [desktop prerequisites](../../README.md#build-from-source), Node 24 and Xcode with Swift. Use a logged-in macOS session.
2. Put exactly 18 distinct CR3 photos from one capture day in a folder on the same APFS volume as this checkout. Keep subfolders, sidecars and other photos out of that folder. The reference set came from a Canon EOS R7 and totaled 380,960,340 bytes.
3. From the repo root, run the following commands. Leave the windows alone while the 20 sessions open and close.

```sh
npm ci
npm run benchmark -- "$HOME/Pictures/benchmark-shoot"
```

The script injects a timing probe into a separate Vite build and uses a separate Cargo target in `.build/bench-target`. Every session has a temporary home, a fresh catalog and the application ID `io.fxi.bof.benchmark`. The probe disables folder changes and transfers. The script reads the originals in place and creates 56 sets of temporary APFS clones for the larger scan. It stops if the volume cannot clone the files. It removes the temporary homes, UI and clones on completion or a handled error. An interrupted process can leave private data in `.build/bench-run-*`.

## Read the output

Each of ten runs alternates between the original folder and the larger scan. The operating system can reuse cached data across runs. The reference machine used an internal SSD.

| Metric | Start | End | Samples |
| --- | --- | --- | --- |
| First preview | Call to the startup adapter with the folder argument | First current viewer image decoded | 10 |
| Next frame | Simulated down arrow | Different frame decoded in the viewer | 170 |
| Index | Index request | Final batch from the scanner after grouping 1,008 entries | 10 |
| Metadata | Same index request | Scanner and metadata workers have both finished | 10 |

First preview excludes process launch. Navigation waits for metadata, then allows 500 ms for sorting. Each of 17 forward steps waits 250 ms before dispatching the key, with normal prefetch enabled. The timing ends at WebView image decode and excludes screen refresh. Indexing and metadata overlap. The rate on the site divides 1,008 by median index time in seconds and rounds to the nearest hundred. The repeated files make this a directory scan test. Performance on a card full of unique photos can differ.

The median averages the two middle values. The 95th percentile uses nearest rank, so for ten runs it is the slowest observation. The script writes aggregate timings and machine specifications to `.build/benchmark.json`. Review them and the site’s method text before updating `site/benchmark.json`. Keep the source photos, paths, logs, temporary files and catalogs private. The benchmark never runs in CI or ships with the app.
