// js/theme.js — 9 Temas estilo AI Center, 6 Acentos + Custom, Contraste WCAG e Rascunho Reversível

export const THEMES = [
  { id: "amoled",   name: "Meia-Noite",   desc: "Preto puro OLED",      isDark: true,  themeColor: "#000000", swatches: ["#000000", "#111319", "#f3f5fa"] },
  { id: "dark",     name: "Escuro Slate", desc: "Azul-noite suave",     isDark: true,  themeColor: "#0d1117", swatches: ["#0d1117", "#1c2430", "#edf2f7"] },
  { id: "nord",     name: "Nord",         desc: "Cinza ártico frio",    isDark: true,  themeColor: "#1e2430", swatches: ["#1e2430", "#2e3749", "#eceff4"] },
  { id: "dracula",  name: "Dracula",      desc: "Violeta contrastado",  isDark: true,  themeColor: "#191a24", swatches: ["#191a24", "#292c3e", "#f8f8f2"] },
  { id: "forest",   name: "Floresta",     desc: "Verde profundo",       isDark: true,  themeColor: "#0b1410", swatches: ["#0b1410", "#192b23", "#ebf5ef"] },
  { id: "espresso", name: "Espresso",     desc: "Castanho quente",      isDark: true,  themeColor: "#14100e", swatches: ["#14100e", "#29201c", "#f5efe9"] },
  { id: "light",    name: "Claro Suave",  desc: "Anti-brilho AA",       isDark: false, themeColor: "#eef1f6", swatches: ["#eef1f6", "#f7f9fc", "#0f172a"] },
  { id: "sepia",    name: "Sépia",        desc: "Papel quente",         isDark: false, themeColor: "#efe8db", swatches: ["#efe8db", "#f7f2e7", "#2c2218"] },
  { id: "mint",     name: "Menta",        desc: "Verde-claro calmo",    isDark: false, themeColor: "#e7f1ec", swatches: ["#e7f1ec", "#f2f8f5", "#0f241d"] },
];

export const ACCENTS = [
  { id: "blue",    name: "Azul",      hex: "#3b82f6" },
  { id: "cyan",    name: "Ciano",     hex: "#06b6d4" },
  { id: "violet",  name: "Violeta",   hex: "#8b5cf6" },
  { id: "emerald", name: "Esmeralda", hex: "#10b981" },
  { id: "amber",   name: "Âmbar",     hex: "#f59e0b" },
  { id: "rose",    name: "Rosa",      hex: "#f43f5e" },
];

export function getThemeMeta(themeId) {
  return THEMES.find((t) => t.id === themeId) || THEMES[0];
}

export function isValidHex(val) {
  return /^#[0-9a-fA-F]{6}$/.test(String(val || "").trim());
}

function relativeLuminance(hex) {
  const clean = hex.replace("#", "");
  const rgb = [0, 2, 4].map((i) => {
    const c = parseInt(clean.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
}

function contrastRatio(hexA, hexB) {
  const l1 = relativeLuminance(hexA);
  const l2 = relativeLuminance(hexB);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

export function computeAccentContrast(hex) {
  if (!isValidHex(hex)) return "#ffffff";
  const cWhite = contrastRatio(hex, "#ffffff");
  const cDark = contrastRatio(hex, "#0b0d12");
  return cWhite >= cDark ? "#ffffff" : "#0b0d12";
}

export function resolveAccentHex(prefs) {
  if (prefs.accentId === "custom" && isValidHex(prefs.accentHex)) {
    return prefs.accentHex;
  }
  const found = ACCENTS.find((a) => a.id === prefs.accentId);
  return found ? found.hex : ACCENTS[0].hex;
}

export function enrichThemePrefs(prefs) {
  const meta = getThemeMeta(prefs.theme);
  const accentHex = resolveAccentHex(prefs);
  const accentContrast = computeAccentContrast(accentHex);
  return {
    ...prefs,
    theme: meta.id,
    isDark: meta.isDark,
    themeColor: meta.themeColor,
    lastDarkTheme: meta.isDark ? meta.id : (prefs.lastDarkTheme || "amoled"),
    lastLightTheme: !meta.isDark ? meta.id : (prefs.lastLightTheme || "light"),
    accentHex,
    accentContrast,
  };
}

export function applyThemeToDom(rawPrefs) {
  const p = enrichThemePrefs(rawPrefs);
  const html = document.documentElement;
  html.dataset.theme = p.theme;
  html.dataset.isDark = p.isDark ? "1" : "0";
  html.dataset.radius = p.radius || "normal";
  html.dataset.density = p.density || "comfortable";
  html.dataset.font = p.font || "sans";
  html.dataset.motion = p.motion === "reduced" ? "reduced" : "auto";
  html.dataset.sidebar = p.sidebarCollapsed ? "rail" : "expanded";

  html.style.setProperty("--accent", p.accentHex);
  html.style.setProperty("--accent-contrast", p.accentContrast);

  if (document.body) {
    document.body.classList.toggle("glass-cards", Boolean(p.glass));
  }

  const metaTheme = document.querySelector('meta[name="theme-color"]');
  if (metaTheme) metaTheme.setAttribute("content", p.themeColor);
  return p;
}

export function toggleQuickDarkLight(prefs) {
  const meta = getThemeMeta(prefs.theme);
  const nextTheme = meta.isDark ? (prefs.lastLightTheme || "light") : (prefs.lastDarkTheme || "amoled");
  return enrichThemePrefs({ ...prefs, theme: nextTheme });
}
