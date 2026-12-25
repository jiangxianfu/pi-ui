import { existsSync, readFileSync } from "node:fs";
import { defineConfig } from "mygo-cli";
import pkg from "./package.json" with { type: "json" };

const updatePublicKey = process.env.PI_DESKTOP_UPDATE_PUBLIC_KEY
  ?? (existsSync("update/mygo-update.pub") ? readFileSync("update/mygo-update.pub", "utf8").trim() : "");
const updateGitHub = process.env.PI_DESKTOP_UPDATE_GITHUB;
const updateURL = process.env.PI_DESKTOP_UPDATE_URL;
const updates = updatePublicKey && (updateGitHub || updateURL) ? {
  publicKey: updatePublicKey,
  ...(updateGitHub ? { github: updateGitHub } : { url: updateURL }),
  tagPrefix: "desktop-v",
  changelog: "CHANGELOG.md",
  deltas: 0,
  privateKey: process.env.PI_DESKTOP_UPDATE_PRIVATE_KEY_FILE,
} : undefined;

export default defineConfig({
  name: "pi-ui",
  slug: "pi-ui",
  identifier: "dev.pi.desktop",
  version: pkg.version,
  devUrl: "http://127.0.0.1:5173",
  devCommand: "npm run dev:web",
  buildCommand: "npm run build:web",
  frontendDist: "dist",
  bindings: "src/mygo.ts",
  out: "build",
  updates,
  macos: {
    signingIdentity: process.env.MACOS_SIGNING_IDENTITY || "-",
    notarize: process.env.NOTARY_KEYCHAIN ? {
      keychainProfile: "notary",
      keychain: process.env.NOTARY_KEYCHAIN,
    } : undefined,
  },
  windows: {
    certificate: process.env.WINDOWS_CERTIFICATE_FILE,
  },
  linux: {
    comment: "Desktop client for the Pi coding agent",
    categories: ["Development", "Utility"],
    command: "pi-ui",
  },
});

