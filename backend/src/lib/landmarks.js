'use strict';

/**
 * Well-known Conakry landmarks & neighbourhoods. Street addresses are rarely used in
 * Conakry; people give directions by quartier and landmark. Used by SMS/call-center
 * booking and as an offline geocoding fallback. Coordinates are approximate centroids —
 * production geocoding goes through Google Places when a key is configured.
 */
const LANDMARKS = [
  { key: 'KALOUM', name: 'Kaloum (Centre-ville)', lat: 9.5092, lng: -13.7122, aliases: ['CENTRE VILLE', 'CENTREVILLE', 'DOWNTOWN'] },
  { key: 'PORT', name: 'Port Autonome de Conakry', lat: 9.5156, lng: -13.7200, aliases: ['PORT AUTONOME'] },
  { key: 'TOMBO', name: 'Tombo', lat: 9.5130, lng: -13.7130, aliases: [] },
  { key: 'SANDERVALIA', name: 'Sandervalia', lat: 9.5150, lng: -13.7060, aliases: [] },
  { key: 'COLEAH', name: 'Coléah', lat: 9.5260, lng: -13.6770, aliases: ['COLEA'] },
  { key: 'CAMAYENNE', name: 'Camayenne', lat: 9.5350, lng: -13.6880, aliases: ['CORNICHE'] },
  { key: 'DONKA', name: 'Hôpital Donka', lat: 9.5390, lng: -13.6830, aliases: ['HOPITAL DONKA', 'CHU DONKA'] },
  { key: 'BELLEVUE', name: 'Belle-Vue', lat: 9.5410, lng: -13.6800, aliases: ['BELLE VUE'] },
  { key: 'GAMAL', name: 'Université Gamal Abdel Nasser', lat: 9.5420, lng: -13.6730, aliases: ['UNIVERSITE GAMAL', 'UGANC'] },
  { key: 'DIXINN', name: 'Dixinn', lat: 9.5470, lng: -13.6750, aliases: [] },
  { key: 'MADINA', name: 'Marché Madina', lat: 9.5450, lng: -13.6660, aliases: ['MARCHE MADINA'] },
  { key: 'BONFI', name: 'Bonfi', lat: 9.5360, lng: -13.6560, aliases: [] },
  { key: 'MATAM', name: 'Matam', lat: 9.5330, lng: -13.6550, aliases: [] },
  { key: 'HAMDALLAYE', name: 'Hamdallaye', lat: 9.5600, lng: -13.6550, aliases: ['HAMDALAYE'] },
  { key: 'TAOUYAH', name: 'Taouyah', lat: 9.5700, lng: -13.6650, aliases: ['TAWUYAH'] },
  { key: 'AEROPORT', name: 'Aéroport de Gbessia', lat: 9.5769, lng: -13.6120, aliases: ['AIRPORT', 'GBESSIA', 'AEROPORT GBESSIA'] },
  { key: 'MATOTO', name: 'Matoto', lat: 9.5750, lng: -13.6000, aliases: ['MARCHE MATOTO'] },
  { key: 'BAMBETO', name: 'Bambeto', lat: 9.5880, lng: -13.6450, aliases: ['ROND POINT BAMBETO'] },
  { key: 'ENCO5', name: 'Enco 5', lat: 9.5880, lng: -13.5900, aliases: ['ENCO 5', 'ENCO'] },
  { key: 'RATOMA', name: 'Ratoma', lat: 9.5900, lng: -13.6400, aliases: [] },
  { key: 'KIPE', name: 'Kipé', lat: 9.5960, lng: -13.6550, aliases: ['KIPE CENTRE EMETTEUR'] },
  { key: 'SIMBAYA', name: 'Simbaya', lat: 9.5990, lng: -13.6090, aliases: [] },
  { key: 'COSA', name: 'Cosa', lat: 9.6040, lng: -13.6230, aliases: [] },
  { key: 'KAPORO', name: 'Kaporo', lat: 9.6220, lng: -13.6450, aliases: ['KAPORO RAIL'] },
  { key: 'LAMBANYI', name: 'Lambanyi', lat: 9.6250, lng: -13.6200, aliases: ['LAMBANDJI', 'LAMBANYI'] },
  { key: 'KOBAYA', name: 'Kobaya', lat: 9.6270, lng: -13.6720, aliases: [] },
  { key: 'CIMENTERIE', name: 'Cimenterie', lat: 9.6380, lng: -13.5650, aliases: [] },
  { key: 'NONGO', name: 'Nongo', lat: 9.6400, lng: -13.6300, aliases: [] },
  { key: 'SONFONIA', name: 'Sonfonia', lat: 9.6600, lng: -13.5900, aliases: ['UNIVERSITE SONFONIA'] },
  { key: 'KAGBELEN', name: 'Kagbelen', lat: 9.6900, lng: -13.5300, aliases: [] },
  { key: 'COYAH', name: 'Coyah', lat: 9.7066, lng: -13.3870, aliases: [] },
  { key: 'DUBREKA', name: 'Dubréka', lat: 9.7910, lng: -13.5230, aliases: [] },
];

function normalize(text) {
  return String(text || '')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toUpperCase().replace(/[^A-Z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
}

/** Find the best landmark for free text ("rond point bambeto" → BAMBETO). */
function matchLandmark(text) {
  const q = normalize(text);
  if (!q) return null;
  let best = null;
  for (const lm of LANDMARKS) {
    const names = [lm.key, normalize(lm.name), ...lm.aliases.map(normalize)];
    for (const n of names) {
      let score = 0;
      if (q === n) score = 100;
      else if (q.includes(n)) score = 60 + n.length;
      else if (n.includes(q) && q.length >= 4) score = 40 + q.length;
      if (score && (!best || score > best.score)) best = { score, landmark: lm };
    }
  }
  return best ? best.landmark : null;
}

/** Great-circle distance in metres. */
function distanceM(a, b) {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

/** Closest landmark to a point, with its distance. */
function nearestLandmark(point) {
  let best = null;
  for (const lm of LANDMARKS) {
    const d = distanceM(point, lm);
    if (!best || d < best.distanceM) best = { landmark: lm, distanceM: Math.round(d) };
  }
  return best;
}

/** How people in Conakry describe a spot: the landmark itself when close, otherwise "near" it. */
function describePoint(point, lang = 'fr') {
  const n = nearestLandmark(point);
  if (n.distanceM <= 350) return { address: n.landmark.name, landmark: n.landmark.name, distanceM: n.distanceM };
  return { address: `${lang === 'en' ? 'Near' : 'Près de'} ${n.landmark.name}`, landmark: n.landmark.name, distanceM: n.distanceM };
}

module.exports = { LANDMARKS, matchLandmark, normalize, nearestLandmark, describePoint, distanceM };
