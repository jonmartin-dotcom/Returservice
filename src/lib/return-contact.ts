// Kontaktinfo og varslingsmottakere for returer (nytt nov. 2026).
//
// Leses direkte fra process.env her (ikke via lib/env.ts), fordi env.ts har
// driftet litt mellom vareeierne - da kan denne filen være 100 % identisk i
// alle repoer. Alle verdiene ligger i miljøvariabler i Vercel, ikke i koden,
// siden repoene er offentlige og dette er personlige kontaktopplysninger.

function optional(name: string): string | undefined {
  const v = process.env[name];
  return v && v.trim() !== "" ? v.trim() : undefined;
}

function list(name: string): string[] {
  return (optional(name) || "")
    .split(/[,;\s]+/)
    .map((s) => s.trim())
    .filter((s) => s.includes("@"));
}

/**
 * Kontaktperson på lageret som legges inn som mottakerens kontakt hos Bring.
 * Gjør at Bring varsler lageret (e-post/SMS) når returpakken er kommet frem
 * til hentestedet - uten dette ble pakken liggende og sendt tilbake til
 * kunden etter 7 dager (rapportert nov. 2026).
 */
export function warehouseRecipientContact():
  | { name: string; email?: string; phoneNumber?: string }
  | undefined {
  const name = optional("WAREHOUSE_RETURN_CONTACT_NAME");
  const email = optional("WAREHOUSE_RETURN_CONTACT_EMAIL");
  const phoneNumber = optional("WAREHOUSE_RETURN_CONTACT_PHONE");
  if (!name && !email && !phoneNumber) return undefined;
  return {
    name: name || email || "Lager",
    email,
    phoneNumber,
  };
}

export const notifyConfig = {
  get smtpHost() {
    return optional("SMTP_HOST") || "smtp.gmail.com";
  },
  get smtpPort() {
    return Number(optional("SMTP_PORT") || "465");
  },
  get smtpUser() {
    return optional("SMTP_USER");
  },
  get smtpPass() {
    return optional("SMTP_PASSWORD") || optional("SMTP_PASS");
  },
  get smtpFrom() {
    return optional("MAIL_FROM") || optional("SMTP_FROM") || optional("SMTP_USER");
  },
  /** Spring sine faste mottakere (lager/kundeservice). Kommaseparert. */
  get internalRecipients() {
    return list("RETURN_NOTIFY_EMAILS");
  },
  /** Vareeierens egen(e) e-postadresse(r). Kommaseparert. Unik per prosjekt. */
  get goodsOwnerRecipients() {
    return list("GOODS_OWNER_NOTIFY_EMAILS");
  },
  /** Navnet på vareeieren slik det vises i e-posten. */
  get goodsOwnerName() {
    return (
      optional("GOODS_OWNER_NAME") ||
      (optional("WAREHOUSE_RETURN_NAME") || "")
        .replace(/^Spring Logistikk\s*(c\/o|\/)\s*/i, "")
        // "Puer Fons (Ny)" -> "Puer Fons": parentesen er intern, ikke kundevendt.
        .replace(/\s*\([^)]*\)\s*$/, "")
        .trim() ||
      "Vareeier"
    );
  },
};
