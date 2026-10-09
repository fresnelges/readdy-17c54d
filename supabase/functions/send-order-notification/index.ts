import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { Resend } from "npm:resend@3.2.0";

// ─────────────────────────────────────────────────────────────
// Notification de NOUVELLE COMMANDE au marchand (e-mail + WhatsApp).
// Best-effort : si un canal échoue, l'autre est quand même tenté et
// l'action métier (commande déjà créée côté base) reste valide.
//
// - E-mail : via Resend (secret RESEND_API_KEY, RESEND_FROM_DOMAIN optionnel).
// - WhatsApp : via l'API Meta WhatsApp Cloud si les secrets
//   WHATSAPP_ACCESS_TOKEN + WHATSAPP_PHONE_NUMBER_ID sont configurés.
//   Sinon le canal WhatsApp est simplement ignoré.
// ─────────────────────────────────────────────────────────────

const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY") ?? "";
const RESEND_FROM_DOMAIN = Deno.env.get("RESEND_FROM_DOMAIN") ?? "";
const WHATSAPP_ACCESS_TOKEN = Deno.env.get("WHATSAPP_ACCESS_TOKEN") ?? "";
const WHATSAPP_PHONE_NUMBER_ID = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID") ?? "";

interface OrderNotifyPayload {
  merchantEmail?: string;
  merchantName?: string;
  merchantWhatsapp?: string;
  orderId?: number | string;
  orderTitle?: string;
  customerName?: string;
  items: Array<{ name?: string; quantity?: number | string }>;
  total?: number | string;
  currency?: string;
  orderPageUrl?: string;
}

function buildItemsText(items: OrderNotifyPayload["items"]): string {
  return (items || [])
    .map((i) => `${i.name ?? "Article"} ×${i.quantity ?? 1}`)
    .join(", ");
}

function fromAddress(): string {
  if (RESEND_FROM_DOMAIN) return `Zifek <noreply@${RESEND_FROM_DOMAIN}>`;
  return "Zifek <noreply@resend.dev>";
}

function normalizeWhatsapp(raw?: string): string {
  if (!raw) return "";
  return String(raw).replace(/[^0-9]/g, "");
}

async function sendEmail(payload: OrderNotifyPayload): Promise<boolean> {
  if (!RESEND_API_KEY || !payload.merchantEmail) return false;
  try {
    const resend = new Resend(RESEND_API_KEY);
    const itemsText = buildItemsText(payload.items);
    const totalStr = payload.total != null
      ? `${Number(payload.total).toLocaleString("fr-FR")} ${payload.currency || ""}`.trim()
      : "";
    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; background: #ffffff; border-radius: 12px; overflow: hidden; border: 1px solid #e5e7eb;">
        <div style="background: #f59e0b; padding: 24px; text-align: center;">
          <h2 style="color: #ffffff; margin: 0; font-size: 20px;">Nouvelle commande !</h2>
        </div>
        <div style="padding: 24px;">
          <p style="color: #374151; font-size: 14px; margin: 0 0 16px;">Bonjour ${payload.merchantName || ""},</p>
          <p style="color: #374151; font-size: 14px; margin: 0 0 16px;">Vous avez reçu une nouvelle commande${payload.orderId ? ` <strong>#${payload.orderId}</strong>` : ""}.</p>
          <table style="width: 100%; border-collapse: collapse; margin-bottom: 20px;">
            <tr>
              <td style="padding: 8px 12px; color: #6b7280; font-size: 13px; border-bottom: 1px solid #f3f4f6;">Client</td>
              <td style="padding: 8px 12px; color: #111827; font-size: 13px; font-weight: 500; border-bottom: 1px solid #f3f4f6;">${payload.customerName || "Client"}</td>
            </tr>
            <tr>
              <td style="padding: 8px 12px; color: #6b7280; font-size: 13px; border-bottom: 1px solid #f3f4f6;">Articles</td>
              <td style="padding: 8px 12px; color: #111827; font-size: 13px; border-bottom: 1px solid #f3f4f6;">${itemsText || "—"}</td>
            </tr>
            ${totalStr ? `<tr>
              <td style="padding: 8px 12px; color: #6b7280; font-size: 13px; border-bottom: 1px solid #f3f4f6;">Total</td>
              <td style="padding: 8px 12px; color: #111827; font-size: 13px; font-weight: 700; border-bottom: 1px solid #f3f4f6;">${totalStr}</td>
            </tr>` : ""}
          </table>
          ${payload.orderPageUrl ? `<a href="${payload.orderPageUrl}" style="display:inline-block; background:#111827; color:#ffffff; text-decoration:none; font-size:13px; font-weight:600; padding:12px 22px; border-radius:9999px;">Voir la commande</a>` : ""}
          <p style="color: #9ca3af; font-size: 12px; margin: 20px 0 0;">Email envoyé automatiquement par Zifek.</p>
        </div>
      </div>
    `;
    const { error } = await resend.emails.send({
      from: fromAddress(),
      to: [payload.merchantEmail],
      subject: `Nouvelle commande${payload.orderId ? ` #${payload.orderId}` : ""} — ${itemsText || "commande"}`,
      html,
    });
    if (error) {
      console.error("Resend error:", error);
      return false;
    }
    return true;
  } catch (err) {
    console.error("Email send error:", err);
    return false;
  }
}

async function sendWhatsapp(payload: OrderNotifyPayload): Promise<boolean> {
  const to = normalizeWhatsapp(payload.merchantWhatsapp);
  if (!WHATSAPP_ACCESS_TOKEN || !WHATSAPP_PHONE_NUMBER_ID || !to) return false;
  try {
    const itemsText = buildItemsText(payload.items);
    const totalStr = payload.total != null
      ? `${Number(payload.total).toLocaleString("fr-FR")} ${payload.currency || ""}`.trim()
      : "";
    const body =
      `🛒 Nouvelle commande${payload.orderId ? ` #${payload.orderId}` : ""}\n` +
      `Client : ${payload.customerName || "Client"}\n` +
      `Articles : ${itemsText || "—"}` +
      (totalStr ? `\nTotal : ${totalStr}` : "");

    const res = await fetch(
      `https://graph.facebook.com/v19.0/${WHATSAPP_PHONE_NUMBER_ID}/messages`,
      {
        method: "POST",
        headers: {
          "Authorization": `Bearer ${WHATSAPP_ACCESS_TOKEN}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to,
          type: "text",
          text: { preview_url: false, body },
        }),
      },
    );
    if (!res.ok) {
      console.error("WhatsApp error:", res.status, await res.text());
      return false;
    }
    return true;
  } catch (err) {
    console.error("WhatsApp send error:", err);
    return false;
  }
}

serve(async (req: Request) => {
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), { status: 405 });
  }

  try {
    const payload: OrderNotifyPayload = await req.json();
    if (!payload || !Array.isArray(payload.items)) {
      return new Response(JSON.stringify({ error: "Missing required fields" }), { status: 400 });
    }

    // Les deux canaux sont tentés indépendamment (best-effort).
    const [emailSent, whatsappSent] = await Promise.all([
      sendEmail(payload),
      sendWhatsapp(payload),
    ]);

    return new Response(
      JSON.stringify({ success: emailSent || whatsappSent, emailSent, whatsappSent }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  } catch (err) {
    console.error("Edge function error:", err);
    return new Response(JSON.stringify({ error: "Internal server error" }), { status: 500 });
  }
});
