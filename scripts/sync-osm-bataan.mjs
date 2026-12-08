import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const OVERPASS_ENDPOINTS = [
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];

const MUNICIPALITY_CENTROIDS = [
  { name: "Balanga City", lat: 14.6761, lng: 120.5413 },
  { name: "Limay", lat: 14.5621, lng: 120.5982 },
  { name: "Mariveles", lat: 14.4331, lng: 120.4852 },
  { name: "Orani", lat: 14.8007, lng: 120.5364 },
  { name: "Dinalupihan", lat: 14.8778, lng: 120.4664 },
  { name: "Orion", lat: 14.6209, lng: 120.5812 },
  { name: "Pilar", lat: 14.6641, lng: 120.5562 },
  { name: "Abucay", lat: 14.7214, lng: 120.5349 },
  { name: "Samal", lat: 14.7676, lng: 120.5425 },
  { name: "Hermosa", lat: 14.8321, lng: 120.5067 },
  { name: "Bagac", lat: 14.5997, lng: 120.3911 },
  { name: "Morong", lat: 14.6777, lng: 120.2654 },
];

const STOP_WORDS = new Set([
  "brgy",
  "barangay",
  "hall",
  "halls",
  "clinic",
  "clinics",
  "center",
  "centers",
  "office",
  "offices",
  "branch",
  "branches",
  "bataan",
  "city",
  "municipality",
  "municipal",
  "the",
  "of",
  "and",
]);

function haversineKm(latA, lngA, latB, lngB) {
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(latB - latA);
  const dLng = toRad(lngB - lngA);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(latA)) * Math.cos(toRad(latB)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.atan2(Math.sqrt(Math.min(1, a)), Math.sqrt(Math.max(0, 1 - a)));
}

function normalizeTokens(name, municipality) {
  const muniTokens = new Set(
    municipality
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim()
      .split(/\s+/)
      .filter((t) => t.length > 0 && t !== "city"),
  );
  const collapsed = name
    .toLowerCase()
    .replace(/\b(?:[a-z]\.){2,}[a-z]?\.?/g, (m) => m.replace(/\./g, ""));
  const raw = collapsed
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const filtered = raw.filter((t) => !STOP_WORDS.has(t) && !muniTokens.has(t));
  return (filtered.length > 0 ? filtered : raw).sort();
}

function normalizePlaceKey(name, municipality) {
  const cleanMuni = municipality
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${cleanMuni}::${normalizeTokens(name, municipality).join("-")}`;
}

function inferMunicipality(tags, lat, lng) {
  const rawHints = [
    tags["addr:city"],
    tags["addr:municipality"],
    tags["addr:town"],
    tags["is_in:municipality"],
    tags["is_in:city"],
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  for (const town of MUNICIPALITY_CENTROIDS) {
    const shortName = town.name.toLowerCase().replace(" city", "");
    if (rawHints.includes(shortName)) {
      return town.name;
    }
  }

  let best = MUNICIPALITY_CENTROIDS[0];
  let bestDist = Number.POSITIVE_INFINITY;
  for (const town of MUNICIPALITY_CENTROIDS) {
    const dist = haversineKm(lat, lng, town.lat, town.lng);
    if (dist < bestDist) {
      bestDist = dist;
      best = town;
    }
  }
  return best.name;
}

function classifyCategory(tags, name) {
  const lowerName = name.toLowerCase();
  const amenity = tags.amenity || "";
  const office = tags.office || "";
  const shop = tags.shop || "";

  if (amenity === "bank") {
    return "bank";
  }
  if (amenity === "bus_station" || amenity === "ferry_terminal") {
    return "transport";
  }
  if (amenity === "fast_food" || shop === "supermarket" || shop === "mall") {
    return "retail_food";
  }
  if (
    amenity === "hospital" ||
    amenity === "clinic" ||
    amenity === "doctors" ||
    amenity === "pharmacy"
  ) {
    return "health";
  }
  if (amenity === "townhall") {
    if (
      lowerName.includes("barangay") ||
      lowerName.includes("brgy") ||
      lowerName.includes("sangguniang")
    ) {
      return "barangay";
    }
    return "city_municipal";
  }
  if (office === "government") {
    if (
      lowerName.includes("barangay") ||
      lowerName.includes("brgy") ||
      lowerName.includes("sangguniang")
    ) {
      return "barangay";
    }
    if (
      lowerName.includes("municipal hall") ||
      lowerName.includes("city hall") ||
      lowerName.includes("capitol")
    ) {
      return "city_municipal";
    }
    return "gov_agency";
  }
  if (amenity === "police" || amenity === "post_office") {
    return "gov_agency";
  }
  return null;
}

function buildTags(tags, category) {
  const result = new Set();
  const add = (val) => {
    if (!val) return;
    const clean = String(val).trim().toLowerCase().slice(0, 32);
    if (clean.length >= 2) result.add(clean);
  };
  if (tags.amenity) add(tags.amenity.replace(/_/g, " "));
  if (tags.shop) add(tags.shop.replace(/_/g, " "));
  if (tags.office) add(tags.office.replace(/_/g, " "));
  if (tags.brand) add(tags.brand);
  if (tags.operator) add(tags.operator);
  if (tags.amenity === "pharmacy") {
    add("pharmacy");
    add("drugstore");
    add("medicine");
  }
  if (tags.amenity === "bank") {
    add("bank");
    add("atm");
  }
  if (tags.amenity === "police") {
    add("police");
    add("pnp");
  }
  if (category === "barangay") {
    add("barangay");
    add("brgy");
  }
  if (category === "transport") {
    add("terminal");
    add("commute");
  }
  return [...result].slice(0, 8);
}

function buildAddress(tags, municipality) {
  const parts = [
    tags["addr:housenumber"],
    tags["addr:street"],
    tags["addr:barangay"] || tags["addr:suburb"] || tags["addr:quarter"],
  ].filter(Boolean);
  if (parts.length > 0) {
    return `${parts.join(", ")}, ${municipality}, Bataan`.slice(0, 140);
  }
  return `${municipality}, Bataan`;
}

function defaultHoursForCategory(category, tags) {
  if (tags.opening_hours && tags.opening_hours.length <= 72) {
    return tags.opening_hours;
  }
  if (category === "bank") return "Mon–Fri 9:00 AM – 3:00 PM";
  if (category === "retail_food") return "Daily 8:00 AM – 9:00 PM";
  if (category === "transport") return "Daily 5:00 AM – 9:00 PM";
  if (category === "health") return "Mon–Sat 8:00 AM – 5:00 PM";
  return "Mon–Fri 8:00 AM – 5:00 PM";
}

function loadSeededPlaces() {
  const seedFile = readFileSync(
    resolve("src/domain/bataan-seed.ts"),
    "utf8",
  );
  const seeds = [];
  const regex =
    /seedPlace\(\s*"([^"]+)",\s*"([^"]+)",\s*"([^"]+)",\s*"([^"]+)",[\s\S]*?(\d+\.\d+),\s*(\d+\.\d+)/g;
  let match;
  while ((match = regex.exec(seedFile)) !== null) {
    seeds.push({
      id: match[1],
      name: match[2],
      municipality: match[3],
      category: match[4],
      lat: Number(match[5]),
      lng: Number(match[6]),
    });
  }
  return seeds;
}

const BATAAN_POLYGON = [
  [14.932, 120.43],
  [14.908, 120.535],
  [14.848, 120.558],
  [14.79, 120.565],
  [14.71, 120.568],
  [14.66, 120.595],
  [14.58, 120.635],
  [14.48, 120.625],
  [14.41, 120.575],
  [14.37, 120.49],
  [14.415, 120.41],
  [14.54, 120.365],
  [14.63, 120.285],
  [14.705, 120.235],
  [14.765, 120.265],
  [14.81, 120.345],
  [14.875, 120.39],
];

const EXCLUDED_NEIGHBOR_TERMS = [
  "subic",
  "olongapo",
  "zambales",
  "castillejos",
  "lubao",
  "floridablanca",
  "pampanga",
  "guagua",
  "cavite",
  "corregidor",
];

function isPointInBataan(lat, lng) {
  let inside = false;
  for (
    let i = 0, j = BATAAN_POLYGON.length - 1;
    i < BATAAN_POLYGON.length;
    j = i++
  ) {
    const [yi, xi] = BATAAN_POLYGON[i];
    const [yj, xj] = BATAAN_POLYGON[j];
    const intersect =
      yi > lat !== yj > lat &&
      lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi;
    if (intersect) {
      inside = !inside;
    }
  }
  return inside;
}

async function fetchOverpass() {
  const query = `[out:json][timeout:30];
(
  nwr["amenity"~"^(townhall|hospital|clinic|pharmacy|doctors|bank|police|post_office|bus_station|ferry_terminal|fast_food)$"](14.37,120.23,14.94,120.64);
  nwr["office"="government"](14.37,120.23,14.94,120.64);
  nwr["shop"~"^(mall|supermarket)$"](14.37,120.23,14.94,120.64);
);
out center tags;`;

  for (const url of OVERPASS_ENDPOINTS) {
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Accept: "application/json",
          "User-Agent": "CrowdQ-PH-OSM-Sync/1.0",
        },
        body: `data=${encodeURIComponent(query)}`,
      });
      if (!response.ok) {
        console.error(`Mirror ${url} returned HTTP ${response.status}`);
        continue;
      }
      const text = await response.text();
      if (!text.trim().startsWith("{")) {
        console.error(`Mirror ${url} returned non-JSON response`);
        continue;
      }
      const data = JSON.parse(text);
      if (Array.isArray(data.elements)) {
        console.log(`Fetched ${data.elements.length} raw elements from ${url}`);
        return data.elements;
      }
    } catch (err) {
      console.error(`Mirror ${url} failed:`, err.message);
    }
  }
  throw new Error("All Overpass mirrors failed.");
}

async function main() {
  const seeded = loadSeededPlaces();
  console.log(`Loaded ${seeded.length} curated seed places for deduplication.`);
  const seedKeys = new Set(
    seeded.map((s) => normalizePlaceKey(s.name, s.municipality)),
  );

  const elements = await fetchOverpass();
  const candidates = [];

  for (const el of elements) {
    const tags = el.tags || {};
    const rawName = (tags.name || "").replace(/\s+/g, " ").trim();
    if (rawName.length < 3) continue;

    const lat = typeof el.lat === "number" ? el.lat : el.center?.lat;
    const lng = typeof el.lon === "number" ? el.lon : el.center?.lon;
    if (typeof lat !== "number" || typeof lng !== "number") continue;
    if (!isPointInBataan(lat, lng)) continue;

    const neighborCheckText = [
      rawName,
      tags["addr:city"],
      tags["addr:municipality"],
      tags["addr:province"],
      tags["is_in:city"],
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    if (EXCLUDED_NEIGHBOR_TERMS.some((term) => neighborCheckText.includes(term))) {
      continue;
    }

    const category = classifyCategory(tags, rawName);
    if (!category) continue;

    const municipality = inferMunicipality(tags, lat, lng);
    const key = normalizePlaceKey(rawName, municipality);

    if (seedKeys.has(key)) continue;

    const nearSeedDuplicate = seeded.some((s) => {
      if (haversineKm(lat, lng, s.lat, s.lng) > 0.2) return false;
      const aTokens = new Set(normalizeTokens(rawName, municipality));
      const bTokens = normalizeTokens(s.name, s.municipality);
      const overlap = bTokens.filter((t) => aTokens.has(t)).length;
      return overlap > 0 && overlap >= Math.min(aTokens.size, bTokens.length) * 0.5;
    });
    if (nearSeedDuplicate) continue;

    const typePrefix = el.type === "way" ? "w" : el.type === "relation" ? "r" : "n";
    const id = `osm-${typePrefix}-${el.id}`;
    const locationHint =
      tags["addr:barangay"] ||
      tags["addr:suburb"] ||
      tags["addr:street"] ||
      tags.branch ||
      "";

    candidates.push({
      id,
      slug: id,
      rawName,
      locationHint: String(locationHint).replace(/\s+/g, " ").trim(),
      municipality,
      category,
      address: buildAddress(tags, municipality),
      typicalHours: defaultHoursForCategory(category, tags),
      tags: buildTags(tags, category),
      lat: Number(lat.toFixed(5)),
      lng: Number(lng.toFixed(5)),
    });
  }

  const deduped = [];
  for (const cand of candidates) {
    const candKey = normalizePlaceKey(cand.rawName, cand.municipality);
    const dup = deduped.find(
      (existing) =>
        normalizePlaceKey(existing.rawName, existing.municipality) === candKey &&
        haversineKm(existing.lat, existing.lng, cand.lat, cand.lng) < 0.12,
    );
    if (!dup) {
      deduped.push(cand);
    }
  }

  const nameCountsByTown = new Map();
  for (const item of deduped) {
    const groupKey = `${item.municipality}::${item.rawName.toLowerCase()}`;
    nameCountsByTown.set(groupKey, (nameCountsByTown.get(groupKey) || 0) + 1);
  }

  const seenDisambiguated = new Map();
  const finalPois = deduped.map((item) => {
    const groupKey = `${item.municipality}::${item.rawName.toLowerCase()}`;
    let displayName = item.rawName;
    if ((nameCountsByTown.get(groupKey) || 0) > 1) {
      if (
        item.locationHint &&
        !displayName.toLowerCase().includes(item.locationHint.toLowerCase())
      ) {
        displayName = `${item.rawName} (${item.locationHint})`;
      } else {
        const nextIdx = (seenDisambiguated.get(groupKey) || 0) + 1;
        seenDisambiguated.set(groupKey, nextIdx);
        displayName = `${item.rawName} (${item.municipality} #${nextIdx})`;
      }
    }
    return {
      id: item.id,
      slug: item.slug,
      name: displayName.slice(0, 90),
      municipality: item.municipality,
      category: item.category,
      address: item.address,
      typicalHours: item.typicalHours,
      tags: item.tags,
      lat: item.lat,
      lng: item.lng,
    };
  });

  finalPois.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));

  const outPath = resolve("src/domain/bataan-osm-pois.json");
  writeFileSync(outPath, `${JSON.stringify(finalPois, null, 2)}\n`, "utf8");

  const byCategory = {};
  for (const poi of finalPois) {
    byCategory[poi.category] = (byCategory[poi.category] || 0) + 1;
  }
  console.log(`Wrote ${finalPois.length} Bataan OSM POIs to ${outPath}`);
  console.log("Category breakdown:", JSON.stringify(byCategory, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
