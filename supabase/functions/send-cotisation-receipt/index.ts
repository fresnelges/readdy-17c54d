import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { Resend } from "npm:resend@3.2.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

interface ReceiptPayload {
  to?: string;
  memberName?: string;
  orgName?: string;
  period?: string;
  amount?: string;
  paid?: boolean;
  receiptNumber?: string;
  fileName?: string;
  pdfBase64?: string;
}

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "method_not_allowed" }, 405);

  // 1) Vérification du porteur du jeton (client anon uniquement pour l'auth).
  const authHeader = req.headers.get("Authorization") ?? "";
  const token = authHeader.replace("Bearer ", "").trim();
  if (!token) return json({ error: "unauthorized" }, 401);

  const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
  if (!supabaseUrl || !anonKey) return json({ error: "server_not_configured" }, 500);

  const authClient = createClient(supabaseUrl, anonKey);
  const { data: userData, error: userError } = await authClient.auth.getUser(token);
  if (userError || !userData?.user) return json({ error: "unauthorized" }, 401);

  // 2) Envoi du reçu via Resend (clés stockées dans les secrets du Backend).
  const apiKey = Deno.env.get("RESEND_API_KEY") ?? "";
  const fromDomain = Deno.env.get("RESEND_FROM_DOMAIN") ?? "";
  if (!apiKey || !fromDomain) return json({ success: false, error: "email_not_configured" });

  try {
    const payload = (await req.json()) as ReceiptPayload;
    if (!payload.to || !payload.pdfBase64) return json({ error: "missing_fields" }, 400);

    const memberName = escapeHtml(payload.memberName || "Membre");
    const orgName = escapeHtml(payload.orgName || "Votre association");
    const period = escapeHtml(payload.period || "");
    const amount = escapeHtml(payload.amount || "");
    const receiptNumber = escapeHtml(payload.receiptNumber || "");
    const statusText = payload.paid ? "Cotisation reçue — à jour" : "Cotisation en attente de règlement";

    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; background: #ffffff; border: 1px solid #e5e7eb; border-radius: 12px; overflow: hidden;">
        <div style="background: #b45309; padding: 22px 24px;">
          <p style="color: #ffffff; margin: 0; font-size: 11px; letter-spacing: 0.18em; text-transform: uppercase;">ZIFEK · Espace association</p>
          <h1 style="color: #ffffff; margin: 6px 0 0; font-size: 19px;">Votre reçu de cotisation</h1>
        </div>
        <div style="padding: 22px 24px;">
          <p style="color: #374151; font-size: 14px; margin: 0 0 16px;">Bonjour ${memberName},</p>
          <p style="color: #4b5563; font-size: 13px; line-height: 1.6; margin: 0 0 18px;">
            Veuillez trouver ci-joint votre reçu de cotisation pour <strong>${orgName}</strong>.
          </p>
          <table style="width: 100%; border-collapse: collapse; margin-bottom: 18px;">
            <tr>
              <td style="padding: 8px 12px; color: #6b7280; font-size: 12px; border-bottom: 1px solid #f3f4f6;">Période</td>
              <td style="padding: 8px 12px; color: #111827; font-size: 12px; font-weight: 600; border-bottom: 1px solid #f3f4f6; text-align: right;">${period}</td>
            </tr>
            <tr>
              <td style="padding: 8px 12px; color: #6b7280; font-size: 12px; border-bottom: 1px solid #f3f4f6;">Montant</td>
              <td style="padding: 8px 12px; color: #111827; font-size: 12px; font-weight: 600; border-bottom: 1px solid #f3f4f6; text-align: right;">${amount}</td>
            </tr>
            <tr>
              <td style="padding: 8px 12px; color: #6b7280; font-size: 12px; border-bottom: 1px solid #f3f4f6;">Statut</td>
              <td style="padding: 8px 12px; color: #111827; font-size: 12px; font-weight: 600; border-bottom: 1px solid #f3f4f6; text-align: right;">${statusText}</td>
            </tr>
            <tr>
              <td style="padding: 8px 12px; color: #6b7280; font-size: 12px;">N° de reçu</td>
              <td style="padding: 8px 12px; color: #111827; font-size: 12px; font-weight: 600; text-align: right;">${receiptNumber}</td>
            </tr>
          </table>
          <p style="color: #9ca3af; font-size: 11px; margin: 0;">
            Le reçu est joint à cet e-mail au format PDF. Conservez-le pour vos justificatifs.
          </p>
        </div>
      </div>
    `;

    const resend = new Resend(apiKey);
    const { error } = await resend.emails.send({
      from: `ZIFEK <noreply@${fromDomain}>`,
      to: [payload.to],
      subject: `Reçu de cotisation — ${payload.period || ""} — ${payload.orgName || "Association"}`,
      html,
      attachments: [
        {
          filename: payload.fileName || "recu-cotisation.pdf",
          content: payload.pdfBase64,
        },
      ],
    });

    if (error) {
      console.error("Resend error:", error);
      return json({ success: false, error: "send_failed" });
    }
    return json({ success: true });
  } catch (err) {
    console.error("send-cotisation-receipt error:", err);
    return json({ success: false, error: "send_failed" }, 500);
  }
});
