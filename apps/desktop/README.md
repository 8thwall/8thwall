# 8th Wall Desktop

![Screen recording of 8th Wall Desktop and Blender side by side. 8th Wall Desktop's viewport is showing a desert island scene. As changes to a 3D model are saved in Blender, the Studio viewport updates to reflect the new version of the asset.](./docs/preview.gif)

## Usage

- Install from https://8thwall.org/downloads

### Previewing on a remote device

Open the preview QR panel and choose **Cloudflare Quick Tunnel** to preview on a phone
without an account or terminal commands. Select **Start Cloudflare Tunnel** to download
and verify the official cloudflared utility if needed. Wait for the HTTPS URL and QR
code to appear (this can take a few minutes), then scan the QR code on your device.

The URL is temporary and publicly reachable by anyone who has it. Do not use a tunnel
for confidential projects or production hosting. Select **Stop Cloudflare Tunnel**
when finished; the tunnel also stops when its local project server stops or the
desktop app exits. The existing manual proxy (such as ngrok) and direct IP modes
remain available.

## Development

### General Setup

Follow general setup instructions from [CONTRIBUTING.md](../../CONTRIBUTING.md)

### Node Setup

**Electron requires node v22! Upgrade your local node version with nvm first before continuing!**

To manage multiple node versions, [install nvm](https://github.com/nvm-sh/nvm#installing-and-updating), then:

```
nvm install 22
nvm alias desktop 22
nvm install 18.17.1
nvm alias xrhome 18.17.1
nvm use desktop
```

### Running locally

2. Run the following in `reality/cloud/xrhome`:
```bash
nvm use xrhome
npm install --legacy-peer-deps
npm run dev:desktop:hot
```
3. In a separate terminal,  run the following in `apps/desktop`:
```bash
nvm use desktop
npm install
npm run app:start
```

### Testing

Run the focused Quick Tunnel regression tests from the repository root with
Node 22.18 or newer (no Cloudflare account or network access required):

```sh
node --test apps/desktop/test/cloudflare-tunnel-test.mjs
```

### Publishing Releases

See [RELEASING.md](./RELEASING.md)
