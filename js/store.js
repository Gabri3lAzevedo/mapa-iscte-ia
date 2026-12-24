// js/store.js — Estado persistente, lazy load por campus e parser .ics com suporte a RRULE semanal

import { enrichThemePrefs } from "./theme.js";

export const PREFS_KEY = "mapa_iscte_prefs_v1";

const DEFAULT_PREFS = {
  theme: "amoled",
  isDark: true,
  themeColor: "#000000",
  lastDarkTheme: "amoled",
  lastLightTheme: "light",
  accentId: "blue",
  accentHex: "#3b82f6",
  accentContrast: "#ffffff",
  radius: "normal",
  density: "comfortable",
  font: "sans",
  glass: true,
  motion: "auto",
  sidebarCollapsed: false,
  accessibleOnly: false,
  lastCampusId: null,
  pinnedByCampus: {},
  recentByCampus: {},
};

export function loadPrefs() {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    const merged = {
      ...DEFAULT_PREFS,
      ...parsed,
      pinnedByCampus:
        parsed.pinnedByCampus && typeof parsed.pinnedByCampus === "object"
          ? parsed.pinnedByCampus
          : {},
      recentByCampus:
        parsed.recentByCampus && typeof parsed.recentByCampus === "object"
          ? parsed.recentByCampus
          : {},
    };
    return enrichThemePrefs(merged);
  } catch {
    return enrichThemePrefs({ ...DEFAULT_PREFS });
  }
}

export function savePrefs(partial) {
  const next = enrichThemePrefs({ ...loadPrefs(), ...partial });
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(next));
  } catch {
    // Ignorar erros de quota / modo privado
  }
  return next;
}

export class CampusStore {
  constructor() {
    this.manifest = null;
    this.campusCache = new Map();
  }

  async loadManifest() {
    if (this.manifest) return this.manifest;
    const res = await fetch("./data/manifest.json", { cache: "no-cache" });
    if (!res.ok) throw new Error(`Falha ao carregar manifest.json (HTTP ${res.status})`);
    this.manifest = await res.json();
    return this.manifest;
  }

  async loadCampus(campusId) {
    const manifest = await this.loadManifest();
    const entry = manifest.campuses.find((c) => c.id === campusId) || manifest.campuses[0];
    if (!entry) throw new Error("Nenhum campus configurado no manifest.");
    if (this.campusCache.has(entry.id)) {
      return this.campusCache.get(entry.id);
    }
    const res = await fetch(`./${entry.dataUrl}`, { cache: "default" });
    if (!res.ok) throw new Error(`Falha ao carregar campus "${entry.id}" (HTTP ${res.status})`);
    const data = await res.json();
    this.campusCache.set(entry.id, data);
    return data;
  }
}

const ICS_DAY_MAP = { SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 };

/**
 * Parser client-side de .ics (Deadliner / Fénix+ / Moodle) com expansão de RRULE:FREQ=WEEKLY.
 * Encontra a próxima aula futura (ou aula iniciada há menos de 90 min) com campo LOCATION.
 */
export function parseNextClassFromIcs(icsText, now = new Date()) {
  const unfolded = String(icsText || "").replace(/\r\n[ \t]/g, "").replace(/\n[ \t]/g, "");
  const blocks = unfolded.split("BEGIN:VEVENT").slice(1);
  const minTimeMs = now.getTime() - 90 * 60 * 1000;
  const horizonMs = now.getTime() + 14 * 24 * 3600 * 1000;
  const candidates = [];

  for (const blk of blocks) {
    const endIdx = blk.indexOf("END:VEVENT");
    const body = endIdx >= 0 ? blk.slice(0, endIdx) : blk;
    const getField = (name) => {
      const m = body.match(new RegExp(`^${name}(?:;[^:]*)?:(.*)$`, "mi"));
      return m ? m[1].trim() : "";
    };

    const location = getField("LOCATION").replace(/\\,/g, ",").replace(/\\n/g, " ").trim();
    if (!location) continue;
    const summary = getField("SUMMARY").replace(/\\,/g, ",").trim() || "Aula";
    const dtStart = parseIcsDate(getField("DTSTART"));
    if (!dtStart) continue;

    const rruleRaw = getField("RRULE");
    if (!rruleRaw) {
      const ms = dtStart.getTime();
      if (ms >= minTimeMs) {
        candidates.push({ summary, location, start: dtStart });
      }
      continue;
    }

    // Parse EXDATEs (datas excluídas, ex.: feriados)
    const exDates = new Set();
    for (const m of body.matchAll(/^EXDATE(?:;[^:]*)?:(.*)$/gmi)) {
      for (const tok of m[1].split(",")) {
        const d = parseIcsDate(tok);
        if (d) exDates.add(toDayKey(d));
      }
    }

    const rparts = Object.fromEntries(
      rruleRaw.split(";").map((kv) => kv.split("=")).filter((p) => p.length === 2).map(([k, v]) => [k.toUpperCase(), v.toUpperCase()])
    );

    if (rparts.FREQ !== "WEEKLY") {
      if (dtStart.getTime() >= minTimeMs) candidates.push({ summary, location, start: dtStart });
      continue;
    }

    const interval = Math.max(1, parseInt(rparts.INTERVAL || "1", 10) || 1);
    const until = rparts.UNTIL ? parseIcsDate(rparts.UNTIL) : null;
    const count = rparts.COUNT ? parseInt(rparts.COUNT, 10) : Infinity;
    const byDays = rparts.BYDAY
      ? rparts.BYDAY.split(",").map((d) => ICS_DAY_MAP[d.slice(-2)]).filter((n) => n !== undefined)
      : [dtStart.getDay()];

    const effectiveEnd = Math.min(horizonMs, until ? until.getTime() : horizonMs);
    if (effectiveEnd < minTimeMs) continue;

    // Avançar semanalmente a partir de dtStart (máx 104 semanas para segurança)
    const startWeekAnchor = new Date(dtStart.getFullYear(), dtStart.getMonth(), dtStart.getDate() - dtStart.getDay());
    let emitted = 0;
    for (let w = 0; w < 104 && emitted < count; w += interval) {
      const weekBase = new Date(startWeekAnchor.getFullYear(), startWeekAnchor.getMonth(), startWeekAnchor.getDate() + w * 7);
      if (weekBase.getTime() > effectiveEnd + 7 * 86400000) break;

      for (const dow of byDays) {
        const occ = new Date(
          weekBase.getFullYear(),
          weekBase.getMonth(),
          weekBase.getDate() + dow,
          dtStart.getHours(),
          dtStart.getMinutes(),
          dtStart.getSeconds()
        );
        const ms = occ.getTime();
        if (ms < dtStart.getTime()) continue;
        if (ms > effectiveEnd) continue;
        emitted++;
        if (emitted > count) break;
        if (exDates.has(toDayKey(occ))) continue;
        if (ms >= minTimeMs) {
          candidates.push({ summary, location, start: occ });
        }
      }
    }
  }

  candidates.sort((a, b) => a.start.getTime() - b.start.getTime());
  return candidates[0] || null;
}

function toDayKey(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function parseIcsDate(raw) {
  const s = String(raw || "").trim();
  const m = s.match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?$/);
  if (!m) return null;
  const [, y, mo, d, h = "08", mi = "00", sec = "00", isUtc] = m;
  if (isUtc) return new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi, +sec));
  return new Date(+y, +mo - 1, +d, +h, +mi, +sec);
}
