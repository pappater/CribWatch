# CribWatch

Turn spare Android phones and laptops into a night-vision baby monitor with motion & cry alerts, two-way audio, remote lullabies, OLED blackout mode, and Picture-in-Picture viewing.

## Version 1: Zero-Node GitHub Pages (`https://pappater.github.io/cribwatch/`)

CribWatch v1 runs **100% standalone on GitHub Pages with no Node server required**:
- Room pairing, device presence, and alerts use encrypted **MQTT-over-WSS** (`SHA-256` room topic + `AES-256-GCM` payload encryption in the browser).
- Live video & audio still stream **peer-to-peer directly over your home Wi-Fi** via WebRTC.
- Add an optional **Private Room PIN** and tap **Pair Link** to share a 1-tap invite URL (`?room=...&pin=...`) across your phones and laptop.

### Deploy to GitHub Pages with GitHub Actions
1. Create a **Public** GitHub repository named **`cribwatch`** under your account.
2. Push this project to `main` (including `.github/workflows/deploy-gh-pages.yml`).
3. In GitHub, open **Settings → Pages** and set **Source** to **GitHub Actions**.
4. Open **`https://pappater.github.io/cribwatch/`** on your phones and laptop.

## Version 2 / Offline LAN Mode: Local Node Server (`server.ts`)

If you want 100% offline home-Wi-Fi signaling without internet access (or self-hosted v2 infrastructure):
```bash
npm install
npm run setup:https
npm run build
npm start
```
Then switch Signaling Transport to **Custom / Local Node Server (v2)** inside the **4-Phone Setup** tab (or open `?mode=ws`).
