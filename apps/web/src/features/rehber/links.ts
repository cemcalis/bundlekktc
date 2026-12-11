/**
 * Editor-curated outbound cards on the outages page. Hosts are the operators' public sites; they are
 * flagged in docs/progress/web-rest.md for the owner to verify before launch.
 */
export const OUTAGE_LINKS = [
  { key: "linkKibtek", textKey: "linkKibtekText", href: "https://www.kibtek.com/" },
  { key: "linkFlights", textKey: "linkFlightsText", href: "https://www.tavkibris.com/" },
  { key: "linkFerry", textKey: "linkFerryText", href: "https://www.akgunler.com/" },
] as const;
