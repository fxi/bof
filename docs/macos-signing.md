# Signing and notarizing bof for macOS

The v0.3.0 preview has no Developer ID signature or Apple notarization. [Installation help](https://fxi.io/bof/#download) covers that preview. This guide is for a future release. The [Desktop workflow](../.github/workflows/desktop.yml) still builds unsigned installers.

Use a Developer ID Application certificate to identify the publisher and an App Store Connect team API key to submit builds to Apple. Test this on one Mac first. Once the process works, move those steps into the two macOS builds and keep publication manual.

## 1. Prepare the publishing team

1. Check the Apple Developer Program membership and team that will publish bof. Have the Account Holder review any pending agreements in the [developer account](https://developer.apple.com/account/). Apple can suspend access until the Account Holder [accepts updated terms](https://developer.apple.com/help/account/access/resolving-access-issues/). An API key handles CI authentication. The agreement still requires a person.
2. In Keychain Access, use **Certificate Assistant → Request a Certificate From a Certificate Authority** and save the request to disk. Have the Account Holder [create a Developer ID Application certificate](https://developer.apple.com/help/account/certificates/create-developer-id-certificates/) using that request. Open the downloaded certificate on the same Mac. Check that **My Certificates** shows its private key underneath.
3. Run `security find-identity -v -p codesigning`. Copy the full identity, including the team ID in parentheses. Export the identity with its private key as a password-protected `.p12` for CI. Store a backup in a secure vault.
4. In **App Store Connect → Users and Access → Integrations**, [request API access](https://developer.apple.com/help/app-store-connect/get-started/app-store-connect-api/) if needed. Create a dedicated team key with Developer access on the same team. Record the issuer ID and key ID. Download the `.p8` once and put it in the vault. A team key can affect other apps on that team. Keep organization credentials separate from personal projects.

## 2. Test on a Mac

Install the [build prerequisites](../README.md#build-from-source) and current Xcode tools. Use a clean checkout and a fresh shell. Replace the example values below and run from the repository root. The first command that talks to Apple checks access before the expensive build.

```bash
set -euo pipefail
export APPLE_SIGNING_IDENTITY='Developer ID Application: Publisher Name (TEAMID)'
export APPLE_API_ISSUER='issuer-uuid'
export APPLE_API_KEY='KEYID'
export APPLE_API_KEY_PATH="$HOME/.private_keys/AuthKey_${APPLE_API_KEY}.p8"
chmod 600 "$APPLE_API_KEY_PATH"
auth=(--key "$APPLE_API_KEY_PATH" --key-id "$APPLE_API_KEY" --issuer "$APPLE_API_ISSUER")
security find-identity -v -p codesigning | grep -F "$APPLE_SIGNING_IDENTITY"
xcrun notarytool history "${auth[@]}" >/dev/null

npm ci
target=aarch64-apple-darwin
rustup target add "$target"
npm run build -- --target "$target" --bundles app,dmg --ci
```

Repeat with `target=x86_64-apple-darwin` for Intel. The [Tauri macOS guide](https://v2.tauri.app/distribute/sign/macos/) describes the signing and notarization variables. Check the build log for a successful submission and stapling. Keep the hardened runtime enabled. Avoid carrying over Electron-specific entitlements.

**The AccessMod variable names differ.** Its [Electron workflow](https://github.com/unige-geohealth/accessmod/blob/main/.github/workflows/accessmod_pipeline.yml) uses `APPLE_API_KEY_ID` for the ID and `APPLE_API_KEY` for a file path. In Tauri, `APPLE_API_KEY` holds the ID, and `APPLE_API_KEY_PATH` holds the path.

## 3. Check the app and the disk image

Run this in the same Bash shell for each target. Use a clean build directory with exactly one matching DMG. Verify the app before touching the image. If the bundler already signed and stapled the final DMG, the checks skip a second submission.

```bash
bundle="src-tauri/target/$target/release/bundle"
app="$bundle/macos/bof.app"
images=("$bundle"/dmg/bof_*.dmg)
test "${#images[@]}" -eq 1 && test -f "${images[0]}" || exit 1
dmg="${images[0]}"

codesign --verify --deep --strict --verbose=2 "$app"
codesign -dv --verbose=4 "$app" 2>&1 | grep -F "Authority=$APPLE_SIGNING_IDENTITY"
xcrun stapler validate "$app"
spctl --assess --type execute -vv "$app"

if ! xcrun stapler validate "$dmg"; then
  codesign --force --timestamp --sign "$APPLE_SIGNING_IDENTITY" "$dmg"
  report="$(xcrun notarytool submit "$dmg" "${auth[@]}" --wait --output-format json)"
  printf '%s\n' "$report"
  jq -e '.status == "Accepted"' <<< "$report"
  xcrun stapler staple "$dmg"
fi
codesign --verify --strict --verbose=2 "$dmg"
codesign -dv --verbose=4 "$dmg" 2>&1 | grep -F "Authority=$APPLE_SIGNING_IDENTITY"
xcrun stapler validate "$dmg"
spctl --assess --type open --context context:primary-signature -vv "$dmg"
shasum -a 256 "$dmg"
```

Install `jq` for the JSON check. Record the submission ID. If Apple rejects a submission, inspect `xcrun notarytool log SUBMISSION_ID "${auth[@]}"`, fix the cause and rebuild. Check the signed app inside the mounted image as well. Test the final download on a clean Mac with Gatekeeper enabled. Calculate release checksums **after** signing and stapling, since both change the file.

## 4. Move the working steps into CI

Use an environment restricted to reviewed release tags with approval for signing. Limit its secrets to the macOS jobs on disposable runners. Run checkout, dependency installation and tests before exposing credentials. Keep secrets out of pull requests, web builds, logs, artifacts and caches.

Store the following as environment secrets. To send a file to the clipboard on macOS, use `base64 -i /path/to/file | pbcopy`, paste into the appropriate secret field and clear the clipboard. Base64 provides no encryption.

| Secret | Value |
| --- | --- |
| `APPLE_CERTIFICATE` | Base64 of the exported .p12 including its private key |
| `APPLE_CERTIFICATE_PASSWORD` | Export password |
| `APPLE_SIGNING_IDENTITY` | Full Developer ID Application identity |
| `APPLE_API_ISSUER` | Team issuer UUID |
| `APPLE_API_KEY` | Key ID |
| `APPLE_API_KEY_BASE64` | Base64 of the .p8 private key |

Map the six secrets to environment variables of the signing step. Run the following setup, preflight, build and verification in **one Bash step** on a fresh macOS runner. Keep shell tracing off. The temporary keychain lets both Tauri and the DMG checks use the same identity.

```bash
set -euo pipefail
umask 077
work="$(mktemp -d "$RUNNER_TEMP/bof-signing.XXXXXX")"
keychain="$work/signing.keychain-db"
password="$(openssl rand -hex 32)"
cleanup() {
  security delete-keychain "$keychain" || true
  rm -rf -- "$work"
}
trap cleanup EXIT
printf '%s' "$APPLE_CERTIFICATE" | base64 -D > "$work/identity.p12"
export APPLE_API_KEY_PATH="$work/AuthKey_${APPLE_API_KEY}.p8"
printf '%s' "$APPLE_API_KEY_BASE64" | base64 -D > "$APPLE_API_KEY_PATH"
security create-keychain -p "$password" "$keychain"
security set-keychain-settings -lut 21600 "$keychain"
security unlock-keychain -p "$password" "$keychain"
security import "$work/identity.p12" -k "$keychain" -P "$APPLE_CERTIFICATE_PASSWORD" -T /usr/bin/codesign
security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$password" "$keychain" >/dev/null
security list-keychains -d user -s "$keychain" "$HOME/Library/Keychains/login.keychain-db"
unset APPLE_CERTIFICATE APPLE_CERTIFICATE_PASSWORD APPLE_API_KEY_BASE64 password
```

Continue from the `auth=(...)` line in step 2, using the matrix target and the already installed dependencies. Run step 3 before copying the DMG into the upload directory. The manual import above clears the certificate variables to prevent a second import by Tauri. Keep the existing draft review and checksum generation. Update the public installation text, release notes and labels when the verified signed installers ship.

If a preflight fails, check pending Apple agreements and membership first, then the team, issuer ID, key ID, key permissions and certificate expiry. A successful history request checks authentication only. Require the final verification even when the build exits successfully. Rotate expiring certificates and revoke any exposed keys before retrying.
