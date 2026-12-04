#!/usr/bin/env node
/**
 * Post-packaging Electron Fuses hardener for TAKT Windows builds.
 * Uses @electron/fuses v2 API to lock down Node/ASAR execution surfaces.
 */
import path from 'node:path';
import fs from 'node:fs';
import { flipFuses, FuseVersion, FuseV1Options } from '@electron/fuses';

async function main() {
  const exeArg = process.argv[2] || path.resolve(process.cwd(), 'release-win', 'win-unpacked', 'TAKT.exe');
  if (!fs.existsSync(exeArg)) {
    console.error(`[fuses] Electron executable not found at: ${exeArg}`);
    process.exit(1);
  }

  await flipFuses(exeArg, {
    version: FuseVersion.V1,
    [FuseV1Options.RunAsNode]: false,
    [FuseV1Options.EnableCookieEncryption]: true,
    [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
    [FuseV1Options.EnableNodeCliInspectArguments]: false,
    [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
    [FuseV1Options.OnlyLoadAppFromAsar]: true,
  });

  console.log(`[fuses] Successfully applied hardened Electron Fuses to ${exeArg}`);
}

main().catch((err) => {
  console.error('[fuses] Failed to apply Electron Fuses:', err);
  process.exit(1);
});
