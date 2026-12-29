import { registerPlugin, SystemBars, SystemBarsStyle } from '@capacitor/core';

const appearance = registerPlugin<{ setBackground(options: { color: string; bottomColor: string }): Promise<void> }>('Appearance');

/** Status and navigation bar icons follow the app's theme, not the phone's. */
export function applySystemBars(dark: boolean, surface: string, bottom: string): void {
  // DARK means light icons for a dark background. Both calls are no-ops in a browser.
  SystemBars.setStyle({ style: dark ? SystemBarsStyle.Dark : SystemBarsStyle.Light })
    .then(() => appearance.setBackground({ color: surface, bottomColor: bottom }))
    .catch(() => undefined);
}
