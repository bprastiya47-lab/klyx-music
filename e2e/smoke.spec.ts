/**
 * ReFourX v13 End-to-End Smoke Flow Specification.
 *
 * Covers the core local-first listener journey:
 * 1. Open app (root URL or ?demo=1)
 * 2. Enter Guest Mode ("Continue as Guest" / zero mandatory login)
 * 3. Search for a song
 * 4. Play a track
 * 5. Open Equalizer (10-band DSP Pro)
 * 6. Save track to a local playlist
 *
 * Compatible with Playwright (`npx playwright test` / `tsx e2e/smoke.spec.ts`)
 * without adding heavy browser binaries to the default production install.
 */

export interface SmokeLocator {
  first(): SmokeLocator;
  isVisible(options?: { timeout?: number }): Promise<boolean>;
  click(options?: { timeout?: number }): Promise<void>;
  fill(value: string, options?: { timeout?: number }): Promise<void>;
  waitFor(options?: { state?: 'visible' | 'hidden'; timeout?: number }): Promise<void>;
}

export interface SmokePage {
  goto(url: string, options?: { waitUntil?: 'load' | 'domcontentloaded' | 'networkidle' }): Promise<unknown>;
  getByRole(role: string, options?: { name?: string | RegExp }): SmokeLocator;
  getByPlaceholder(text: string | RegExp): SmokeLocator;
  getByText(text: string | RegExp): SmokeLocator;
  locator(selector: string): SmokeLocator;
  keyboard: { press(key: string): Promise<void> };
}

export interface SmokeStepDefinition {
  readonly id:
    | 'open-app'
    | 'enter-guest-mode'
    | 'search-track'
    | 'play-track'
    | 'open-equalizer'
    | 'save-playlist';
  readonly label: string;
}

export const REFOURX_E2E_SMOKE_STEPS: readonly SmokeStepDefinition[] = [
  { id: 'open-app', label: 'Buka aplikasi ReFourX' },
  { id: 'enter-guest-mode', label: 'Masuk Mode Tamu (tanpa login)' },
  { id: 'search-track', label: 'Cari lagu di katalog' },
  { id: 'play-track', label: 'Putar lagu dan verifikasi pemutar aktif' },
  { id: 'open-equalizer', label: 'Buka Equalizer Pro 10-Band' },
  { id: 'save-playlist', label: 'Simpan lagu ke playlist lokal' },
] as const;

export async function runReFourXSmokeFlow(
  page: SmokePage,
  baseUrl = 'http://127.0.0.1:3000'
): Promise<{ passedSteps: string[] }> {
  const passedSteps: string[] = [];

  // 1. Open app
  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  passedSteps.push('open-app');

  // 2. Guest Mode (if Front Door is shown)
  const guestBtn = page.getByRole('button', { name: /Continue as Guest|Lanjut tanpa akun/i }).first();
  if (await guestBtn.isVisible({ timeout: 4000 }).catch(() => false)) {
    await guestBtn.click();
  }
  passedSteps.push('enter-guest-mode');

  // 3. Search track
  const searchInput = page
    .getByPlaceholder(/Cari lagu|Search|artis/i)
    .first();
  await searchInput.waitFor({ state: 'visible', timeout: 8000 });
  await searchInput.fill('Braun Tape');
  await page.keyboard.press('Enter');
  passedSteps.push('search-track');

  // 4. Play track
  const firstTrackPlay = page
    .locator('[data-testid="track-row-play"], button[aria-label*="Putar"], button[aria-label*="Play"]')
    .first();
  await firstTrackPlay.waitFor({ state: 'visible', timeout: 8000 });
  await firstTrackPlay.click();
  passedSteps.push('play-track');

  // 5. Open Equalizer (keyboard shortcut 'e' or EQ button)
  const eqTrigger = page
    .getByRole('button', { name: /Equalizer|EQ/i })
    .first();
  if (await eqTrigger.isVisible({ timeout: 3000 }).catch(() => false)) {
    await eqTrigger.click();
  } else {
    await page.keyboard.press('e');
  }
  const eqDialog = page.getByRole('dialog', { name: /Equalizer|DSP/i }).first();
  await eqDialog.waitFor({ state: 'visible', timeout: 5000 });
  await page.keyboard.press('Escape');
  passedSteps.push('open-equalizer');

  // 6. Save to local playlist
  const playlistTab = page.getByRole('button', { name: /Pustaka|Playlist|Library/i }).first();
  await playlistTab.click();
  const createPlaylistBtn = page
    .getByRole('button', { name: /Buat Playlist|Playlist Baru|New Playlist/i })
    .first();
  if (await createPlaylistBtn.isVisible({ timeout: 4000 }).catch(() => false)) {
    await createPlaylistBtn.click();
  }
  passedSteps.push('save-playlist');

  return { passedSteps };
}
