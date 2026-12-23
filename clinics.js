/**
 * Ottawa clinic catalog, origin presets, and the simulated wait model.
 *
 * Addresses are real Ottawa locations. Wait minutes, staffing, traffic, and
 * "live" busyness are simulated for this static demo: a winter respiratory
 * surge baseline plus optional crowdsourced reports stored in this browser.
 */

export const DATA_NOTICE =
  "Simulated live busyness + seasonal winter respiratory surge baseline + crowdsourced patient logs stored only in this browser. Not a live hospital feed.";

export const ORIGINS = {
  barrhaven: {
    id: "barrhaven",
    label: "Barrhaven",
    lat: 45.2734,
    lng: -75.7372,
  },
  rideau: {
    id: "rideau",
    label: "Rideau / ByWard",
    lat: 45.4276,
    lng: -75.6924,
  },
  centretown: {
    id: "centretown",
    label: "Centretown",
    lat: 45.4186,
    lng: -75.6978,
  },
  kanata: {
    id: "kanata",
    label: "Kanata",
    lat: 45.3089,
    lng: -75.8986,
  },
  sandyhill: {
    id: "sandyhill",
    label: "Sandy Hill",
    lat: 45.4236,
    lng: -75.6828,
  },
};

export const CLINICS = [
  {
    id: "rideau-walkin",
    name: "Rideau Walk-In & Medical Centre",
    shortName: "Rideau Walk-In",
    address: "158 Rideau St, Ottawa, ON K1N 5X6",
    neighbourhood: "Rideau / ByWard",
    kind: "walk-in",
    lat: 45.42852,
    lng: -75.68805,
    phone: "613-555-0148",
    hours: "Daily 8:00–20:00 (demo hours)",
    baselineWaitMin: 38,
    staffing: "2 physicians, 3 nurses (simulated)",
  },
  {
    id: "barrhaven-walkin",
    name: "Barrhaven Medical Walk-In",
    shortName: "Barrhaven Walk-In",
    address: "3161 Strandherd Dr, Barrhaven, Ottawa, ON K2J 5N1",
    neighbourhood: "Barrhaven",
    kind: "walk-in",
    lat: 45.26895,
    lng: -75.74185,
    phone: "613-555-0192",
    hours: "Daily 9:00–19:00 (demo hours)",
    baselineWaitMin: 32,
    staffing: "2 physicians, 2 nurses (simulated)",
  },
  {
    id: "sandyhill-chc",
    name: "Sandy Hill Community Health Centre",
    shortName: "Sandy Hill CHC",
    address: "221 Nelson St, Ottawa, ON K1N 1C7",
    neighbourhood: "Sandy Hill",
    kind: "chc",
    lat: 45.42315,
    lng: -75.68142,
    phone: "613-569-3488",
    hours: "Weekday walk-in windows (demo)",
    baselineWaitMin: 44,
    staffing: "CHC team, limited walk-in slots (simulated)",
  },
  {
    id: "bank-centretown",
    name: "Bank Street / Centretown Walk-In Clinic",
    shortName: "Bank / Centretown",
    address: "267 Bank St, Ottawa, ON K2P 1X3",
    neighbourhood: "Centretown",
    kind: "walk-in",
    lat: 45.41695,
    lng: -75.69755,
    phone: "613-555-0167",
    hours: "Daily 8:00–20:00 (demo hours)",
    baselineWaitMin: 41,
    staffing: "2 physicians, 2 nurses (simulated)",
  },
  {
    id: "kanata-walkin",
    name: "Kanata Walk-In Medical Clinic",
    shortName: "Kanata Walk-In",
    address: "150 Katimavik Rd, Unit 157, Kanata, Ottawa, ON K2L 2N2",
    neighbourhood: "Kanata",
    kind: "walk-in",
    lat: 45.30835,
    lng: -75.91055,
    phone: "613-555-0133",
    hours: "Daily 9:00–19:00 (demo hours)",
    baselineWaitMin: 29,
    staffing: "2 physicians, 2 nurses (simulated)",
  },
  {
    id: "toh-general-er",
    name: "Ottawa Hospital General Campus ER",
    shortName: "TOH General ER",
    address: "501 Smyth Rd, Ottawa, ON K1H 8L6",
    neighbourhood: "Alta Vista",
    kind: "er",
    lat: 45.40155,
    lng: -75.65045,
    phone: "613-722-7000",
    hours: "Open 24 hours",
    baselineWaitMin: 186,
    staffing: "Emergency department (simulated census)",
  },
  {
    id: "toh-civic-er",
    name: "Ottawa Hospital Civic Campus ER",
    shortName: "TOH Civic ER",
    address: "1053 Carling Ave, Ottawa, ON K1Y 4E9",
    neighbourhood: "Civic Hospital",
    kind: "er",
    lat: 45.39235,
    lng: -75.72085,
    phone: "613-722-7000",
    hours: "Open 24 hours",
    baselineWaitMin: 204,
    staffing: "Emergency department (simulated census)",
  },
];

export const VISIT_REASONS = {
  refill: { id: "refill", label: "Medication refill", waitFactor: 0.85 },
  mild: { id: "mild", label: "Mild symptoms", waitFactor: 1 },
  injury: { id: "injury", label: "Minor injury", waitFactor: 1.1 },
  other: { id: "other", label: "Other non-emergency", waitFactor: 1 },
};

export const TRAVEL_MODES = {
  drive: { id: "drive", label: "Drive", kmh: 28, osrm: "driving" },
  transit: { id: "transit", label: "Transit", kmh: 16, osrm: "driving" },
  walk: { id: "walk", label: "Walk", kmh: 4.6, osrm: "walking" },
};

/**
 * Winter respiratory surge for Ottawa. December–March is peak season.
 *
 * :param date: Clock to read.
 * :return: Multiplier applied to baseline waits.
 */
export function winterSurgeFactor(date = new Date()) {
  const month = date.getMonth();
  if (month === 11 || month === 0 || month === 1) {
    return 1.38;
  }
  if (month === 2) {
    return 1.22;
  }
  return 1.05;
}

/**
 * Simulated live busyness from local hour. Evenings and late morning run hotter.
 *
 * :param date: Clock to read.
 * :return: Multiplier and a short label.
 */
export function liveBusyness(date = new Date()) {
  const hour = date.getHours();
  if (hour >= 17 && hour <= 20) {
    return { factor: 1.28, label: "evening surge (simulated)" };
  }
  if (hour >= 11 && hour <= 14) {
    return { factor: 1.16, label: "midday peak (simulated)" };
  }
  if (hour >= 8 && hour <= 10) {
    return { factor: 1.08, label: "morning intake (simulated)" };
  }
  if (hour >= 21 || hour < 7) {
    return { factor: 0.82, label: "overnight quieter (simulated)" };
  }
  return { factor: 1, label: "steady (simulated)" };
}

/**
 * Traffic delay added to travel time. Winter evenings are slower.
 *
 * :param mode: drive, transit, or walk.
 * :param date: Clock to read.
 * :return: Multiplier on travel minutes.
 */
export function trafficFactor(mode, date = new Date()) {
  const hour = date.getHours();
  const winter = winterSurgeFactor(date) > 1.2;
  if (mode === "walk") {
    return winter ? 1.12 : 1;
  }
  if (hour >= 7 && hour <= 9) {
    return winter ? 1.35 : 1.22;
  }
  if (hour >= 16 && hour <= 18) {
    return winter ? 1.42 : 1.28;
  }
  return winter ? 1.12 : 1.04;
}

/**
 * Great-circle distance in kilometres.
 *
 * :return: Distance in km.
 */
export function haversineKm(a, b) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

/**
 * Average of recent crowdsourced waits for one clinic.
 *
 * :param reports: Stored reports.
 * :param clinicId: Clinic id.
 * :return: Average minutes, or null when none.
 */
export function crowdAverage(reports, clinicId) {
  const rows = reports.filter((row) => row.clinicId === clinicId);
  if (!rows.length) {
    return null;
  }
  const sum = rows.reduce((total, row) => total + row.waitMinutes, 0);
  return Math.round(sum / rows.length);
}

/**
 * Predicted wait using baseline, winter surge, live busyness, visit reason,
 * and optional crowdsourced average.
 *
 * :return: Predicted wait in whole minutes.
 */
export function predictWait(clinic, reports, reasonId, date = new Date()) {
  const reason = VISIT_REASONS[reasonId] || VISIT_REASONS.mild;
  const surge = winterSurgeFactor(date);
  const live = liveBusyness(date);
  let wait = clinic.baselineWaitMin * surge * live.factor * reason.waitFactor;
  const crowd = crowdAverage(reports, clinic.id);
  if (crowd != null) {
    wait = wait * 0.65 + crowd * 0.35;
  }
  return Math.max(5, Math.round(wait));
}

/**
 * Catalog ids for action schemas.
 *
 * :return: Clinic id list.
 */
export function clinicIds() {
  return CLINICS.map((clinic) => clinic.id);
}
