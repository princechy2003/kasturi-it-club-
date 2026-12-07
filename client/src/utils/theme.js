/**
 * Applies the club's admin-configured "Primary Color" (Admin → Club
 * Settings) to the header/primary-button surfaces across the whole app,
 * by setting the --brand / --brand-dark CSS custom properties on <html>
 * (see :root in index.css, which defaults them to the built-in teal).
 *
 * Falls back to doing nothing (keeping the default teal) if the hex is
 * missing or invalid — an admin typing a bad value should never leave
 * the app in a broken/uncolored state.
 */
export function applyBrandColor(hex) {
  const rgb = hexToRgb(hex);
  if (!rgb) return;
  const root = document.documentElement.style;
  root.setProperty('--brand', hex);
  root.setProperty('--brand-dark', rgbToHex(darken(rgb, 0.22)));
}

function hexToRgb(hex) {
  if (!hex) return null;
  const m = /^#?([0-9a-f]{6}|[0-9a-f]{3})$/i.exec(hex.trim());
  if (!m) return null;
  let h = m[1];
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  const num = parseInt(h, 16);
  return { r: (num >> 16) & 255, g: (num >> 8) & 255, b: num & 255 };
}

function rgbToHex({ r, g, b }) {
  const c = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

function darken({ r, g, b }, amount) {
  return { r: r * (1 - amount), g: g * (1 - amount), b: b * (1 - amount) };
}
