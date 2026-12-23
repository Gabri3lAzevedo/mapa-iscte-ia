// js/store.js — Gestão de estado, lazy load por campus, preferências e leitor leve .ics

const PREFS_KEY = "mapa_iscte_prefs_v1";

export function loadPrefs() {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return {
      theme: parsed.theme === "light" ? "light" : "amoled",
      motion: parsed.motion === "reduced" ? "reduced" : "auto",
      accessibleOnly: Boolean(parsed.accessibleOnly),
      lastCampusId: parsed.lastCampusId || null,
    };
  } catch {
    return { theme: "amoled", motion: "auto", accessibleOnly: false, lastCampusId: null };
  }
}

export function savePrefs(partial) {
  const next = { ...loadPrefs(), ...partial };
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

/**
 * Parser leve client-side de .ics (Deadliner / Fénix+ / Moodle)
 * Deteta a próxima aula futura (ou a aula a decorrer) com campo LOCATION.
 */
export function parseNextClassFromIcs(icsText, now = new Date()) {
  const unfolded = String(icsText || "").replace(/\r\n[ \t]/g, "").replace(/\n[ \t]/g, "");
  const blocks = unfolded.split("BEGIN:VEVENT").slice(1);
  const candidates = [];

  for (const blk of blocks) {
    const endIdx = blk.indexOf("END:VEVENT");
    const body = endIdx >= 0 ? blk.slice(0, endIdx) : blk;
    const getField = (name) => {
      const m = body.match(new RegExp(`^${name}(?:;[^:]*)?:(.*)$`, "mi"));
      return m ? m[1].trim() : "";
    };
    const location = getField("LOCATION").replace(/\\,/g, ",").replace(/\\n/g, " ");
    if (!location) continue;
    const summary = getField("SUMMARY").replace(/\\,/g, ",");
    const dtStartRaw = getField("DTSTART");
    const dt = parseIcsDate(dtStartRaw);
    if (!dt) continue;
    // Aceita aulas a começar daqui em diante ou que começaram há menos de 90 min
    const diffMs = dt.getTime() - now.getTime();
    if (diffMs > -90 * 60 * 1000) {
      candidates.push({ summary, location, start: dt, diffMs });
    }
  }

  candidates.sort((a, b) => a.start.getTime() - b.start.getTime());
  return candidates[0] || null;
}

function parseIcsDate(raw) {
  const s = String(raw || "").trim();
  const m = s.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z)?$/);
  if (!m) return null;
  const [, y, mo, d, h, mi, sec, isUtc] = m;
  if (isUtc) {
    return new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi, +sec));
  }
  return new Date(+y, +mo - 1, +d, +h, +mi, +sec);
}
