Choose RAW and JPEG photos with the arrow keys, review your picks and transfer the original files together.

**Unsigned test builds.** macOS builds are unnotarized. Your operating system may warn you or block installation. Verify downloads against SHA256SUMS before testing. Keep backups of your photos and try Copy before Move.

- macOS — Download the DMG for Apple Silicon (arm64) or Intel (x64). Run `shasum -a 256` followed by a space and the path to the DMG. Compare the result with the matching line in `SHA256SUMS`. If it matches and you trust the source, open the DMG and drag bof to Applications.
- Windows — Run the x64 installer.
- Linux — Install the x64 Debian package or make the AppImage executable and run it.

If macOS cannot verify the developer when you first open bof, you can follow [Apple’s instructions](https://support.apple.com/en-us/102445) in **System Settings → Privacy & Security → Open Anyway**. Stop if the download fails verification or macOS says the app is damaged or harmful.

Built with LibRaw 0.22.3 from the [upstream sources](https://www.libraw.org/data/LibRaw-0.22.3.tar.gz) under CDDL 1.0. The COPYRIGHT and LICENSE.CDDL files accompany these installers.
