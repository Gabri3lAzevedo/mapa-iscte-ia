// js/search.js — Pesquisa fuzzy instantânea (sem acentos, tolerante a códigos e POIs)

export function normalizeQuery(str) {
  return String(str || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function compactCode(str) {
  return normalizeQuery(str).replace(/[^a-z0-9]/g, "");
}

const POI_KEYWORDS = {
  wc: ["wc", "casa de banho", "casas de banho", "banho", "toilet", "sanitario"],
  food: ["comida", "cantina", "bar", "cafetaria", "cafe", "almoco", "refeicao", "comer"],
  microwave: ["microondas", "micro-ondas", "micro ondas", "aquecer", "marmita"],
  quiet_study: ["estudo", "silencio", "silencioso", "biblioteca", "estudar", "sala de estudo"],
  group_study: ["grupo", "trabalho de grupo", "reuniao", "lab", "laboratorio"],
  power_outlets: ["tomada", "tomadas", "carregar", "energia", "eletricidade"],
  printer: ["impressora", "imprimir", "reprografia", "fotocopias", "digitalizar"],
  elevator: ["elevador", "elevadores", "acessivel", "cadeira de rodas"],
  atm: ["multibanco", "atm", "dinheiro", "levantar"],
  info: ["rececao", "informacao", "ajuda", "portaria"],
};

export function buildSearchIndex(campusData) {
  const entries = [];
  const buildingsById = new Map((campusData.buildings || []).map((b) => [b.id, b]));

  for (const floor of Object.values(campusData.floors || {})) {
    const b = buildingsById.get(floor.buildingId);
    const bShort = b?.shortName || floor.buildingId;
    const bAliases = (b?.aliases || []).join(" ");

    for (const room of floor.rooms || []) {
      const tagWords = (room.tags || []).flatMap((t) => POI_KEYWORDS[t] || [t]).join(" ");
      const searchText = normalizeQuery(
        `${room.code} ${room.name} ${(room.aliases || []).join(" ")} ${(room.externalCodes || []).join(" ")} ${bShort} ${bAliases} ${floor.code} ${tagWords}`
      );
      const compactCodes = [room.code, ...(room.aliases || []), ...(room.externalCodes || [])]
        .map(compactCode)
        .filter(Boolean);

      entries.push({
        entityType: "room",
        id: room.id,
        code: room.code,
        name: room.name,
        type: room.type,
        buildingId: floor.buildingId,
        buildingName: bShort,
        floorId: floor.id,
        floorCode: floor.code,
        nodeIds: room.doorNodeIds || [],
        center: room.labelPos,
        tags: room.tags || [],
        searchText,
        compactCodes,
        raw: room,
      });
    }

    for (const poi of floor.pois || []) {
      const kw = (POI_KEYWORDS[poi.category] || []).join(" ");
      const searchText = normalizeQuery(`${poi.name} ${poi.category} ${poi.notes || ""} ${kw} ${bShort} ${floor.code}`);
      entries.push({
        entityType: "poi",
        id: poi.id,
        code: poi.category.toUpperCase(),
        name: poi.name,
        type: poi.category,
        buildingId: floor.buildingId,
        buildingName: bShort,
        floorId: floor.id,
        floorCode: floor.code,
        nodeIds: poi.nodeId ? [poi.nodeId] : [],
        center: poi.pos,
        tags: [poi.category],
        searchText,
        compactCodes: [compactCode(poi.name), compactCode(poi.category)],
        raw: poi,
      });
    }
  }
  return entries;
}

export function searchEntities(index, rawQuery, limit = 16) {
  const qNorm = normalizeQuery(rawQuery);
  const qComp = compactCode(rawQuery);
  if (!qNorm) return [];

  const tokens = qNorm.split(/\s+/).filter(Boolean);
  const scored = [];

  for (const item of index) {
    let score = 0;

    // 1) Match exato de código compacto ("2e03" == "2E3", "m104" == "M1.04")
    if (qComp && item.compactCodes.includes(qComp)) {
      score = 120;
    } else if (qComp && item.compactCodes.some((c) => c.startsWith(qComp))) {
      score = 92;
    } else if (item.searchText.includes(qNorm)) {
      score = 78;
    } else if (tokens.every((t) => item.searchText.includes(t))) {
      score = 64;
    } else if (qComp.length >= 2 && item.compactCodes.some((c) => c.includes(qComp))) {
      score = 52;
    } else {
      // Subsequência fuzzy tolerante a gralhas ligeiras
      let matchedTokens = 0;
      for (const t of tokens) {
        if (isSubsequence(t, item.searchText)) matchedTokens++;
      }
      if (matchedTokens === tokens.length && tokens.length > 0) {
        score = 32;
      }
    }

    if (score > 0) {
      if (item.entityType === "room") score += 4;
      scored.push({ item, score });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.item.name.localeCompare(b.item.name, "pt"));
  return scored.slice(0, limit).map((s) => s.item);
}

function isSubsequence(needle, haystack) {
  if (needle.length < 2) return haystack.includes(needle);
  let i = 0;
  for (let j = 0; j < haystack.length && i < needle.length; j++) {
    if (needle[i] === haystack[j]) i++;
  }
  return i === needle.length;
}

export function findEntityByExternalCode(index, codeQuery) {
  const qComp = compactCode(codeQuery);
  if (!qComp) return null;
  const exact = index.find((e) => e.compactCodes.includes(qComp));
  if (exact) return exact;
  const results = searchEntities(index, codeQuery, 1);
  return results[0] || null;
}
