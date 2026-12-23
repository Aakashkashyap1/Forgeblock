# Building the Google Play Store `.aab` File for ForgeBlock

This environment cannot compile Android binaries directly because Java JDK, Android SDK, and Gradle are not installed in this cloud workspace. ForgeBlock is now **fully PWA-compliant and TWA-ready** with icons, web manifest, service worker, offline notice, standalone Privacy Policy (`/privacy.html`), Digital Asset Links template (`/.well-known/assetlinks.json`), and `twa-manifest.json`.

## Option 1 — Easiest (PWABuilder, no local SDK needed)
1. Publish your app so it is live on a public HTTPS URL (for example your Cloud Run URL or custom domain).
2. Open [https://www.pwabuilder.com](https://www.pwabuilder.com) and enter your published HTTPS URL.
3. Confirm all checks pass (manifest, service worker, 192px/512px/maskable icons).
4. Click **Package for stores -> Android -> Generate Package**.
5. Set Package ID `com.forgeblock.enginebuilder`, App Name `ForgeBlock`, Version `1.0.0`, and download the ZIP containing your signed **`.aab`** file and signing keystore.

## Option 2 — Official CLI (Bubblewrap on your computer)
1. Install Node.js 18+ and run:
   ```bash
   npm install -g @bubblewrap/cli
   ```
2. Export/download this project folder (which already includes `twa-manifest.json`). If you publish under a custom domain, update `host`, `iconUrl`, `maskableIconUrl`, and `webManifestUrl` in `twa-manifest.json`.
3. Generate the Android project and build the signed **`.aab`**:
   ```bash
   bubblewrap update
   bubblewrap build
   ```
   Follow the prompts to let Bubblewrap download JDK/Android SDK automatically and create `android.keystore`. It outputs **`app-release-bundle.aab`**.

## Play Console Verification Steps
1. Upload `app-release-bundle.aab` to Google Play Console (Internal Testing or Production track).
2. In **Play Console -> Setup -> App integrity -> App signing**, copy the **SHA-256 certificate fingerprint**.
3. Paste that fingerprint into `public/.well-known/assetlinks.json` (replacing `REPLACE_WITH_YOUR_PLAY_APP_SIGNING_SHA256_FINGERPRINT`) and republish so the Android browser address bar is completely hidden.
4. Set your Play Store Privacy Policy URL to `https://<your-domain>/privacy.html`.
5. Keep your support email as `rajatcomunication@gmail.com`.
6. Complete Data Safety (matches the in-app **App & Data Safety** tab: no ads, no personal data collected, HTTPS encryption for optional AI Lab requests, local data deletion supported).
