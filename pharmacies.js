/**
 * Local Ottawa pharmacy directory for post-visit pickup.
 *
 * Entries are a static neighbourhood list. The page never sends patient data,
 * never loads ads, and never calls a pharmacy or tracking service.
 */

export const PHARMACY_BADGE = "Zero-Tracking Local Care Directory — No patient data shared";

export const PHARMACIES_BY_CLINIC = {
  "rideau-walkin": [
    {
      name: "St. Mary Rideau Pharmacy",
      address: "158 Rideau St, Ottawa, ON K1N 5X6",
      phone: "613-942-1212",
      hoursLabel: "Mon-Fri 8:30-20:00, Sat 9:00-16:00, Sun closed",
      hours: [
        { days: [1, 2, 3, 4, 5], open: "08:30", close: "20:00" },
        { days: [6], open: "09:00", close: "16:00" },
      ],
    },
    {
      name: "Shoppers Drug Mart Rideau & King Edward",
      address: "322 Rideau St, Ottawa, ON K1N 5Y5",
      phone: "613-789-9700",
      hoursLabel: "Daily 9:00-22:00",
      hours: [{ days: [0, 1, 2, 3, 4, 5, 6], open: "09:00", close: "22:00" }],
    },
  ],
  "barrhaven-walkin": [
    {
      name: "Shoppers Drug Mart Chapman Mills",
      address: "3151 Strandherd Dr, Nepean, ON K2J 5N1",
      phone: "613-825-8717",
      hoursLabel: "Daily 8:00-24:00",
      hours: [{ days: [0, 1, 2, 3, 4, 5, 6], open: "08:00", close: "23:59" }],
    },
  ],
  "sandyhill-chc": [
    {
      name: "Shoppers Drug Mart Rideau & King Edward",
      address: "322 Rideau St, Ottawa, ON K1N 5Y5",
      phone: "613-789-9700",
      hoursLabel: "Daily 9:00-22:00",
      hours: [{ days: [0, 1, 2, 3, 4, 5, 6], open: "09:00", close: "22:00" }],
    },
    {
      name: "Campus Pharmacy",
      address: "100 Marie-Curie Private, Ottawa, ON K1N 6N5",
      phone: "613-563-4000",
      hoursLabel: "Mon-Fri 8:30-19:00, Sat-Sun 10:00-14:00",
      hours: [
        { days: [1, 2, 3, 4, 5], open: "08:30", close: "19:00" },
        { days: [0, 6], open: "10:00", close: "14:00" },
      ],
    },
  ],
  "bank-centretown": [
    {
      name: "Loblaw Pharmacy Bank Street",
      address: "296 Bank St, Ottawa, ON K2P 1X8",
      phone: "613-234-9299",
      hoursLabel: "Mon-Fri 8:00-20:00, Sat-Sun 9:00-17:00",
      hours: [
        { days: [1, 2, 3, 4, 5], open: "08:00", close: "20:00" },
        { days: [0, 6], open: "09:00", close: "17:00" },
      ],
    },
    {
      name: "Centretown Pharmacy",
      address: "326 Bank St, Ottawa, ON K2P 1Y1",
      phone: "613-422-2900",
      hoursLabel: "Mon-Fri 6:00-18:00, Sat-Sun 9:00-15:00",
      hours: [
        { days: [1, 2, 3, 4, 5], open: "06:00", close: "18:00" },
        { days: [0, 6], open: "09:00", close: "15:00" },
      ],
    },
  ],
  "kanata-walkin": [
    {
      name: "Kanata Compounding Pharmacy",
      address: "150 Katimavik Rd, Kanata, ON K2L 2N2",
      phone: "613-271-6339",
      hoursLabel: "Mon-Thu 9:00-18:00, Fri 9:00-20:00, Sat 10:00-14:00, Sun closed",
      hours: [
        { days: [1, 2, 3, 4], open: "09:00", close: "18:00" },
        { days: [5], open: "09:00", close: "20:00" },
        { days: [6], open: "10:00", close: "14:00" },
      ],
    },
    {
      name: "Pharmasave Kanata",
      address: "99 Kakulu Rd, Kanata, ON K2L 3C8",
      phone: "613-592-6955",
      hoursLabel: "Mon-Fri 9:00-18:00, Sat 9:00-15:00, Sun 10:00-15:00",
      hours: [
        { days: [1, 2, 3, 4, 5], open: "09:00", close: "18:00" },
        { days: [6], open: "09:00", close: "15:00" },
        { days: [0], open: "10:00", close: "15:00" },
      ],
    },
  ],
  "toh-general-er": [
    {
      name: "Royal Drugs General Campus",
      address: "501 Smyth Rd, Ottawa, ON K1H 8L6",
      phone: "613-731-9152",
      hoursLabel: "Mon-Fri 8:30-18:00, weekends closed",
      hours: [{ days: [1, 2, 3, 4, 5], open: "08:30", close: "18:00" }],
    },
    {
      name: "Shoppers Drug Mart Bank Street",
      address: "1582 Bank St, Ottawa, ON K1H 7Z5",
      phone: "613-523-9016",
      hoursLabel: "Daily 8:00-22:00",
      hours: [{ days: [0, 1, 2, 3, 4, 5, 6], open: "08:00", close: "22:00" }],
    },
  ],
  "toh-civic-er": [
    {
      name: "Royal Drugs Civic Campus",
      address: "1053 Carling Ave, Ottawa, ON K1Y 4E9",
      phone: "613-761-4157",
      hoursLabel: "Mon-Fri 8:30-17:00, weekends closed",
      hours: [{ days: [1, 2, 3, 4, 5], open: "08:30", close: "17:00" }],
    },
    {
      name: "Shoppers Drug Mart Westgate",
      address: "1309 Carling Ave, Ottawa, ON K1Z 7L3",
      phone: "613-722-4277",
      hoursLabel: "Pharmacy counter Mon-Fri 12:00-18:00; call ahead",
      hours: [{ days: [1, 2, 3, 4, 5], open: "12:00", close: "18:00" }],
    },
  ],
};

/**
 * Convert HH:MM to minutes after midnight.
 *
 * :param value: Clock text.
 * :return: Minutes.
 */
function clockMinutes(value) {
  const [hours, minutes] = String(value).split(":").map(Number);
  return hours * 60 + minutes;
}

/**
 * Tell whether a pharmacy is inside a published hours window.
 *
 * :param pharmacy: Directory row.
 * :param date: Local clock.
 * :return: True when the listed hours cover this moment.
 */
export function pharmacyIsOpen(pharmacy, date = new Date()) {
  if (!pharmacy?.hours?.length) {
    return false;
  }
  const day = date.getDay();
  const now = date.getHours() * 60 + date.getMinutes();
  return pharmacy.hours.some((slot) => (
    slot.days.includes(day)
    && now >= clockMinutes(slot.open)
    && now < clockMinutes(slot.close)
  ));
}

/**
 * Pick the nearest listed pharmacy that is open now, or the nearest listing.
 *
 * :param clinicId: Clinic id.
 * :param date: Local clock.
 * :return: Pharmacy summary for the page, or null.
 */
export function nearestOpenPharmacy(clinicId, date = new Date()) {
  const rows = PHARMACIES_BY_CLINIC[clinicId] || [];
  if (!rows.length) {
    return null;
  }
  const open = rows.find((row) => pharmacyIsOpen(row, date));
  const chosen = open || rows[0];
  return {
    name: chosen.name,
    address: chosen.address,
    phone: chosen.phone,
    hoursLabel: chosen.hoursLabel,
    openNow: Boolean(open),
    badge: PHARMACY_BADGE,
    note: open
      ? "Nearest listed pharmacy that is open now. Call ahead; hours can change."
      : "No listed pharmacy is inside its published hours right now. This is the nearest listing. Call ahead.",
  };
}
