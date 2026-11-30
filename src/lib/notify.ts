// E-postvarsel når en retur opprettes (nytt nov. 2026).
//
// Sendes til vareeier + Spring sine faste mottakere (lager), og inneholder
// sporingsnummeret fra Bring. Sendes via SMTP (Google Workspace/Gmail som
// standard: smtp.gmail.com:465 med et app-passord).
//
// Varselet skal ALDRI stoppe selve returen: feiler e-posten, logges det og
// kunden får fortsatt etiketten/QR-koden sin.

import nodemailer from "nodemailer";
import { notifyConfig } from "./return-contact";

export interface ReturnNotificationLine {
  articleNumber: string;
  articleName?: string;
  quantity: number;
}

export interface ReturnNotificationData {
  returnOrderNumber: string;
  orderNumber: string;
  trackingNumber: string;
  trackingUrl?: string;
  deliveryMethod: "LABEL" | "QR";
  reasonLabel: string;
  message?: string;
  customer: {
    name: string;
    email?: string;
    phone?: string;
    street?: string;
    postalCode?: string;
    city?: string;
  };
  lines: ReturnNotificationLine[];
  /** false hvis returordren IKKE ble opprettet i Ongoing (pakken kommer likevel). */
  ongoingOk: boolean;
  ongoingError?: string;
}

function esc(s: string | undefined | null): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function buildReturnEmail(data: ReturnNotificationData, goodsOwnerName: string) {
  const method = data.deliveryMethod === "QR" ? "QR-kode (etikettfri)" : "PDF-etikett";
  const address = [
    data.customer.street,
    [data.customer.postalCode, data.customer.city].filter(Boolean).join(" "),
  ]
    .filter(Boolean)
    .join(", ");

  const subject =
    `${data.ongoingOk ? "" : "OBS: "}Ny retur på vei - ${goodsOwnerName} - ` +
    `ordre ${data.orderNumber} - sporing ${data.trackingNumber}`;

  const warningText = data.ongoingOk
    ? ""
    : `OBS: Returordren ble IKKE opprettet i Ongoing (${data.ongoingError || "ukjent feil"}). ` +
      `Pakken er likevel booket hos Bring og er på vei - opprett returordren manuelt.\n\n`;

  const linesText = data.lines
    .map((l) => `- ${l.quantity} x ${l.articleName || l.articleNumber} (${l.articleNumber})`)
    .join("\n");

  const text =
    warningText +
    `En kunde har registrert en retur for ${goodsOwnerName}.\n\n` +
    `Sporingsnummer: ${data.trackingNumber}\n` +
    (data.trackingUrl ? `Sporing: ${data.trackingUrl}\n` : "") +
    `Returordre: ${data.returnOrderNumber}\n` +
    `Opprinnelig ordre: ${data.orderNumber}\n` +
    `Returmåte: ${method}\n` +
    `Årsak: ${data.reasonLabel}\n` +
    (data.message ? `Melding fra kunden: ${data.message}\n` : "") +
    `\nKunde: ${data.customer.name}\n` +
    (address ? `Adresse: ${address}\n` : "") +
    (data.customer.phone ? `Telefon: ${data.customer.phone}\n` : "") +
    (data.customer.email ? `E-post: ${data.customer.email}\n` : "") +
    `\nVarer:\n${linesText}\n` +
    `\n--\nDette er et automatisk varsel fra returservicen. E-posten kan ikke besvares.\n`;

  const row = (label: string, value: string) =>
    `<tr><td style="padding:4px 12px 4px 0;color:#555;vertical-align:top">${esc(label)}</td>` +
    `<td style="padding:4px 0">${value}</td></tr>`;

  const html =
    `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#111;max-width:600px">` +
    (data.ongoingOk
      ? ""
      : `<p style="background:#fde8e8;border:1px solid #f5b5b5;padding:10px;border-radius:4px">` +
        `<strong>OBS:</strong> Returordren ble <strong>ikke</strong> opprettet i Ongoing ` +
        `(${esc(data.ongoingError || "ukjent feil")}). Pakken er likevel booket hos Bring og er på vei - ` +
        `opprett returordren manuelt.</p>`) +
    `<p>En kunde har registrert en retur for <strong>${esc(goodsOwnerName)}</strong>.</p>` +
    `<p style="font-size:18px;margin:16px 0">Sporingsnummer: <strong>${esc(data.trackingNumber)}</strong>` +
    (data.trackingUrl
      ? `<br><a href="${esc(data.trackingUrl)}" style="font-size:14px">Spor pakken hos Bring</a>`
      : "") +
    `</p>` +
    `<table style="border-collapse:collapse">` +
    row("Returordre", esc(data.returnOrderNumber)) +
    row("Opprinnelig ordre", esc(data.orderNumber)) +
    row("Returmåte", esc(method)) +
    row("Årsak", esc(data.reasonLabel)) +
    (data.message ? row("Melding fra kunden", esc(data.message)) : "") +
    row("Kunde", esc(data.customer.name)) +
    (address ? row("Adresse", esc(address)) : "") +
    (data.customer.phone ? row("Telefon", esc(data.customer.phone)) : "") +
    (data.customer.email ? row("E-post", esc(data.customer.email)) : "") +
    `</table>` +
    `<p style="margin-top:16px"><strong>Varer</strong></p><ul>` +
    data.lines
      .map(
        (l) =>
          `<li>${esc(String(l.quantity))} x ${esc(l.articleName || l.articleNumber)} ` +
          `<span style="color:#777">(${esc(l.articleNumber)})</span></li>`
      )
      .join("") +
    `</ul>` +
    `<p style="margin-top:24px;color:#777;font-size:12px">Dette er et automatisk varsel fra returservicen. ` +
    `E-posten kan ikke besvares.</p></div>`;

  return { subject, text, html };
}

export async function sendReturnNotification(
  data: ReturnNotificationData
): Promise<{ sent: boolean; error?: string }> {
  const cfg = notifyConfig;
  const to = Array.from(
    new Set([...cfg.goodsOwnerRecipients, ...cfg.internalRecipients].map((e) => e.toLowerCase()))
  );

  if (to.length === 0) {
    console.warn("[notify] Ingen mottakere satt (GOODS_OWNER_NOTIFY_EMAILS/RETURN_NOTIFY_EMAILS) - sender ikke e-post.");
    return { sent: false, error: "Ingen mottakere konfigurert" };
  }
  if (!cfg.smtpUser || !cfg.smtpPass) {
    console.warn("[notify] SMTP_USER/SMTP_PASSWORD mangler - sender ikke e-post.");
    return { sent: false, error: "SMTP ikke konfigurert" };
  }

  const { subject, text, html } = buildReturnEmail(data, cfg.goodsOwnerName);

  try {
    const transporter = nodemailer.createTransport({
      host: cfg.smtpHost,
      port: cfg.smtpPort,
      secure: cfg.smtpPort === 465,
      auth: { user: cfg.smtpUser, pass: cfg.smtpPass },
      // Holdes korte, så et tregt e-postsvar ikke får hele returen til å
      // tidsavbrytes i Vercel.
      connectionTimeout: 5000,
      greetingTimeout: 5000,
      socketTimeout: 8000,
      // Gjenbruk samme SMTP-tilkobling for alle mottakerne.
      pool: true,
      maxConnections: 1,
    });

    // Én e-post per mottaker (ikke felles Til/Kopi): da ser f.eks. vareeieren
    // bare sin egen adresse, og ikke hvem andre som har fått varselet.
    // Sendes fra en noreply-adresse (MAIL_FROM, f.eks. noreply@springnova.no):
    // dette er kun et varsel, så vi setter ikke Svar-til.
    const from = `"Returvarsel ${cfg.goodsOwnerName.replace(/"/g, "")}" <${cfg.smtpFrom}>`;
    const failed: string[] = [];
    try {
      for (const recipient of to) {
        try {
          const info = await transporter.sendMail({ from, to: recipient, subject, text, html });
          console.log(`[notify] Retur-e-post sendt til ${recipient} (${info.messageId})`);
        } catch (err) {
          failed.push(recipient);
          console.error(`[notify] Klarte ikke å sende retur-e-post til ${recipient}:`, err);
        }
      }
    } finally {
      transporter.close();
    }
    if (failed.length > 0) {
      return { sent: failed.length < to.length, error: `Feilet for: ${failed.join(", ")}` };
    }
    return { sent: true };
  } catch (err) {
    console.error("[notify] Klarte ikke å sende retur-e-post:", err);
    return { sent: false, error: (err as Error).message };
  }
}
