import "jsr:@supabase/supabase-js@2";

// ─────────────────────────────────────────────────────────────
// ZIFEK — OCR de facture (photo / PDF) vers facture structurée
//
// POST { fileBase64, mimeType }  →  { invoice: {...}, provider }
//
// - Image (jpg/png/webp) : envoyée à un modèle vision.
// - PDF                  : envoyé à l'API Responses d'OpenAI (input_file).
// Le fournisseur est choisi selon les clés configurées (OpenAI > OpenRouter > xAI).
// ─────────────────────────────────────────────────────────────

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const PROMPT = `Tu es un moteur d'extraction de données de factures (Maroc).
Analyse le document fourni et renvoie UNIQUEMENT un objet JSON valide, sans texte autour :

{
  "customer_name": "nom du fournisseur ou du client facturé",
  "customer_ice": "ICE si présent, sinon vide",
  "customer_phone": "téléphone si présent",
  "customer_email": "email si présent",
  "customer_address": "adresse si présente",
  "number": "numéro de facture si présent",
  "issue_date": "date d'émission au format AAAA-MM-JJ",
  "due_date": "date d'échéance au format AAAA-MM-JJ ou vide",
  "currency": "MAD",
  "tax_rate": 20,
  "description": "objet global de la facture en une phrase",
  "items": [
    { "description": "libellé de la ligne", "quantity": 1, "unit_price": 0 }
  ],
  "total": 0
}

Règles :
- Les montants sont des nombres décimaux sans devise ni espace (ex : 1223.50).
- quantity vaut 1 si elle n'est pas indiquée.
- Si une ligne n'a pas de prix unitaire mais un total, déduis unit_price = total / quantity.
- tax_rate : taux de TVA en pourcentage, 0 si aucune TVA.
- Si une information est absente, mets une chaîne vide (ou 0 pour les nombres).
- Ne jamais inventer de montant : si le total est illisible, mets 0.`;

function json(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function extractJson(raw: string): Record<string, unknown> | null {
  const text = (raw || "").replace(/```[a-zA-Z]*/g, "").replace(/```/g, "").trim();
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return null;
  }
}

interface Provider {
  name: string;
  key: string;
  endpoint: string;
  model: string;
}

function pickProvider(config: Record<string, unknown>): Provider | null {
  const openai = String(config?.openai_api_key || "").trim();
  const openrouter = String(config?.openrouter_api_key || "").trim();
  const xai = String(config?.xai_api_key || "").trim();
  const preferred = String(config?.active_ai_provider || "").trim();

  const build = (id: string): Provider | null => {
    if (id === "openai" && openai) {
      return {
        name: "OpenAI",
        key: openai,
        endpoint: "https://api.openai.com/v1/chat/completions",
        model: "gpt-4o-mini",
      };
    }
    if (id === "openrouter" && openrouter) {
      return {
        name: "OpenRouter",
        key: openrouter,
        endpoint: "https://openrouter.ai/api/v1/chat/completions",
        model: "openai/gpt-4o-mini",
      };
    }
    if (id === "xai" && xai) {
      return {
        name: "xAI",
        key: xai,
        endpoint: "https://api.x.ai/v1/chat/completions",
        model: "grok-2-vision-1212",
      };
    }
    return null;
  };

  // 🔑 Le fournisseur ACTIVÉ par le SuperAdmin est prioritaire.
  for (const id of [preferred, "openai", "openrouter", "xai"]) {
    if (!id) continue;
    const picked = build(id);
    if (picked) return picked;
  }
  return null;
}

async function readImage(provider: Provider, base64: string, mimeType: string): Promise<string | null> {
  const body = {
    model: provider.model,
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: PROMPT },
          { type: "image_url", image_url: { url: `data:${mimeType};base64,${base64}` } },
        ],
      },
    ],
    temperature: 0.1,
    max_tokens: 2000,
  };

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${provider.key}`,
  };
  if (provider.name === "OpenRouter") {
    headers["HTTP-Referer"] = "https://zifek.fr";
    headers["X-Title"] = "Zifek OCR Facture";
  }

  const resp = await fetch(provider.endpoint, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
  });

  if (!resp.ok) {
    const detail = await resp.text().catch(() => "");
    console.error("[invoice-ocr] vision error", resp.status, detail.slice(0, 200));
    throw new Error(`Le moteur OCR a renvoyé une erreur ${resp.status}.`);
  }

  const data = (await resp.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  return data.choices?.[0]?.message?.content || null;
}

async function readPdf(apiKey: string, base64: string): Promise<string | null> {
  const resp = await fetch("https://api.openai.com/v1/responses", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      input: [
        {
          role: "user",
          content: [
            { type: "input_text", text: PROMPT },
            {
              type: "input_file",
              filename: "facture.pdf",
              file_data: `data:application/pdf;base64,${base64}`,
            },
          ],
        },
      ],
    }),
  });

  if (!resp.ok) {
    const detail = await resp.text().catch(() => "");
    console.error("[invoice-ocr] pdf error", resp.status, detail.slice(0, 200));
    throw new Error(`Lecture du PDF impossible (${resp.status}).`);
  }

  const data = (await resp.json()) as {
    output_text?: string;
    output?: { type?: string; content?: { type?: string; text?: string }[] }[];
  };
  if (typeof data.output_text === "string" && data.output_text.trim()) return data.output_text;
  const parts: string[] = [];
  (data.output || []).forEach((item) => {
    (item.content || []).forEach((c) => {
      if (c.type === "output_text" && c.text) parts.push(c.text);
    });
  });
  return parts.join("\n") || null;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Méthode non autorisée." }, 405);

  try {
    const payload = (await req.json()) as Record<string, unknown>;
    const fileBase64 = String(payload?.fileBase64 || "").replace(/^data:[^,]+,/, "");
    const mimeType = String(payload?.mimeType || "image/jpeg");

    if (!fileBase64) return json({ error: "Aucun fichier reçu." }, 400);
    if (fileBase64.length > 12_000_000) {
      return json({ error: "Fichier trop volumineux (10 Mo maximum)." }, 400);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const { createClient } = await import("jsr:@supabase/supabase-js@2");
    const supabase = createClient(supabaseUrl, serviceKey);

    const { data: configData } = await supabase
      .from("zifek")
      .select("openai_api_key, openrouter_api_key, xai_api_key, active_ai_provider")
      .order("id", { ascending: true })
      .limit(1)
      .maybeSingle();

    const provider = pickProvider((configData || {}) as Record<string, unknown>);
    if (!provider) {
      return json({ error: "Aucune clé IA n'est configurée pour l'OCR. Contactez le support." }, 400);
    }

    let raw: string | null = null;
    const isPdf = mimeType === "application/pdf";
    if (isPdf) {
      const openaiKey = String((configData || {}).openai_api_key || "").trim();
      if (!openaiKey) {
        return json(
          { error: "Les PDF nécessitent la clé OpenAI. Importez une photo de la facture, ou contactez le support." },
          400,
        );
      }
      raw = await readPdf(openaiKey, fileBase64);
    } else {
      raw = await readImage(provider, fileBase64, mimeType);
    }

    if (!raw) return json({ error: "Le document n'a pas pu être lu." }, 502);

    const parsed = extractJson(raw);
    if (!parsed) {
      return json({ error: "Le document n'a pas été reconnu comme une facture lisible." }, 422);
    }

    const items = Array.isArray(parsed.items) ? parsed.items : [];
    const cleanItems = items
      .map((it) => {
        const row = it as Record<string, unknown>;
        const quantity = Number(row.quantity) || 1;
        const unitPrice = Number(row.unit_price) || 0;
        return {
          description: String(row.description || "Ligne de facture").slice(0, 200),
          quantity: Math.max(1, Math.round(quantity)),
          unit_price: Math.max(0, unitPrice),
        };
      })
      .slice(0, 60);

    return json({
      provider: provider.name,
      invoice: {
        customer_name: String(parsed.customer_name || "").slice(0, 160),
        customer_ice: String(parsed.customer_ice || "").slice(0, 40),
        customer_phone: String(parsed.customer_phone || "").slice(0, 40),
        customer_email: String(parsed.customer_email || "").slice(0, 120),
        customer_address: String(parsed.customer_address || "").slice(0, 300),
        number: String(parsed.number || "").slice(0, 60),
        issue_date: String(parsed.issue_date || ""),
        due_date: String(parsed.due_date || ""),
        currency: String(parsed.currency || "MAD").slice(0, 8),
        tax_rate: Number(parsed.tax_rate) || 0,
        description: String(parsed.description || "").slice(0, 200),
        total: Number(parsed.total) || 0,
        items: cleanItems,
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Erreur inconnue";
    console.error("[invoice-ocr]", message);
    return json({ error: message }, 500);
  }
});
