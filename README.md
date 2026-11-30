# CribWatch

Turn spare Android phones and laptops into a local-Wi-Fi night-vision baby monitor with motion & cry alerts, two-way audio, remote lullabies, OLED blackout mode, and Picture-in-Picture viewing.

## Deploy to GitHub Pages (`https://pappater.github.io/cribwatch/`)

1. Create a new GitHub repository named **`cribwatch`** under your account.
2. Push this project to the `main` branch:
   ```bash
   git init
   git add .
   git commit -m "Initial CribWatch commit"
   git branch -M main
   git remote add origin https://github.com/pappater/cribwatch.git
   git push -u origin main
   ```
3. In GitHub, open **Settings → Pages** and set **Source** to **GitHub Actions**.
4. The workflow in `.github/workflows/deploy-gh-pages.yml` builds and deploys automatically to `https://pappater.github.io/cribwatch/`.

## Running the Signaling Server (for Version 1 on GitHub Pages or Local Wi-Fi)

GitHub Pages serves static files only, so devices still need `server.ts` for room pairing (`wss://`). Live video & audio remain peer-to-peer over your home Wi-Fi.

### Local Wi-Fi (Mac / Windows / Linux)
```bash
npm install
npm run setup:https
npm run build
npm start
```

### Connecting GitHub Pages (`https://pappater.github.io/cribwatch/`)
Run your local server (`npm start`), expose it over HTTPS/WSS with Cloudflare Tunnel:
```bash
cloudflared tunnel --url http://localhost:3000
```
Copy the `https://....trycloudflare.com` URL and paste it into the signaling banner at `https://pappater.github.io/cribwatch/` (or open `?signal=wss://....trycloudflare.com`).
