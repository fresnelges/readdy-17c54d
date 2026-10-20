import "jsr:@supabase/supabase-js@2";

/**
 * credit-debt-import — Lecture IA d'une page de carnet de dettes (photo).
 *
 * Utilise le système IA du superadmin (table `zifek`) : le commerçant
 * photographie son cahier papier, l'IA extrait la liste « nom → montant »,
 * et le front crée le client + les dettes en un clic.
 *
 * Aucune dette n'est écrite ici : la fonction NE FAIT QUE lire les photos.
 * La validation et l'écriture restent côté front, sous contrôle du commerçant.
 */

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface AiProvider {
  name: string;
  apiKey: string;
  endpoint: string;
  model: string;
  headers: (apiKey: string) => Record<string, string>;
}

type Row = Record<string, unknown>;

function getProviders(): AiProvider[] {
  return [
    {
      name: "xAI",
      apiKey: "",
      endpoint: "https://api.x.ai/v1/chat/completions",
      model: "grok-4.6",
      headers: (key) => ({ "Content-Type": "application/json", Authorization: `Bearer ${key}` }),
    },
    {
      name: "OpenRouter",
      apiKey: "",
      endpoint: "https://openrouter.ai/api/v1/chat/completions",
      model: "openai/gpt-4o-mini",
      headers: (key) => ({
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
        "HTTP-Referer": "https://zifek.fr",
        "X-Title": "Zifek Crédit Import",
      }),
    },
    {
      name: "OpenAI",
      apiKey: "",
      endpoint: "https://api.openai.com/v1/chat/completions",
      model: "gpt-4o-mini",
      headers: (key) => ({ "Content-Type": "application/json", Authorization: `Bearer ${key}` }),
    },
  ];
}

const SYSTEM_PROMPT = `Tu es un assistant comptable pour les commerçants marocains (épiceries, hanout).
On te montre la photo d'une page d'un cahier de dettes (« carnet ») écrit à la main.
Ta mission : extraire chaque dette ligne par ligne.

Pour chaque dette, identifie :
- "name" : le nom de la personne qui a emprunté (ou le nom associé à la dette)
- "amount" : le montant dû (nombre uniquement, sans symbole ni texte). Si plusieurs montants sont listés pour un client, fais la somme. Le point sert de séparateur décimal.
- "description" : la nature de la dette si indiquée (ex : « 2 sacs de farine », « pain »), sinon une chaîne vide.

Règles :
- Regroupe les lignes écrites par client : une seule entrée par personne, avec le total.
- N'invente JAMAIS de nom ni de montant. Si un montant est illisible, ignore la ligne.
- Si la photo ne contient aucune dette lisible, renvoie un tableau vide.

Réponds UNIQUEMENT avec un objet JSON valide, sans texte autour, au format :
{"debts":[{"name":"...","amount":0,"description":"..."}]}`;

function extractText(data: Row): string | null {
  const choices = data.choices as Array<{ message?: { content?: string } }> | undefined;
  if (choices && choices.length > 0 && choices[0].message?.content) return choices[0].message.content;
  const message = data.message as { content?: string } | undefined;
  if (message?.content) return message.content;
  return null;
}

interface ParsedDebt {
  name: string;
  amount: number;
  description: string;
}

function parseDebts(raw: string): ParsedDebt[] {
  let text = (raw || "").trim();
  const fence = text.match(/```[a-zA-Z]*\s*\n?([\s\S]*?)\n?```/);
  if (fence) text = fence[1].trim();
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end === -1) return [];
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(text.slice(start, end + 1)) as Record<string, unknown>;
  } catch {
    return [];
  }
  const list = (parsed.debts || parsed.dettes || parsed.items) as unknown;
  if (!Array.isArray(list)) return [];
  const out: ParsedDebt[] = [];
  for (const entry of list) {
    const row = entry as Row;
    const name = String(row.name ?? row.nom ?? "").trim();
    const amtRaw = String(row.amount ?? row.montant ?? "").replace(/[^0-9.,-]/g, "").replace(",", ".");
    const amount = parseFloat(amtRaw);
    if (!name || isNaN(amount) || amount <= 0) continue;
    out.push({
      name,
      amount: Math.round(amount * 100) / 100,
      description: String(row.description ?? row.note ?? "").trim(),
    });
  }
  return out;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const payload = (await req.json()) as Row;
    const images = (payload?.images as string[]) || [];
    if (!Array.isArray(images) || images.length === 0) {
      return new Response(JSON.stringify({ error: "Aucune photo fournie." }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const { createClient } = await import("jsr:@supabase/supabase-js@2");
    const supabase = createClient(supabaseUrl, serviceKey);

    const { data: configData } = await supabase
      .from("zifek")
      .select("xai_api_key, openrouter_api_key, openai_api_key, active_ai_provider")
      .order("id", { ascending: true })
      .limit(1)
      .maybeSingle();
    const config = configData as Row | null;

    const providers = getProviders();
    let active: AiProvider | null = null;
    if (config) {
      const xai = String(config.xai_api_key ?? "").trim();
      const or = String(config.openrouter_api_key ?? "").trim();
      const oa = String(config.openai_api_key ?? "").trim();
      const preferred = String(config.active_ai_provider ?? "xai").trim() || "xai";

      // 🔑 Fournisseur ACTIVÉ par le SuperAdmin en premier, puis secours.
      const order = [preferred, "xai", "openai", "openrouter"];
      const seen = new Set<string>();
      for (const id of order) {
        if (seen.has(id)) continue;
        seen.add(id);
        if (id === "xai" && xai) {
          const p = providers.find((x) => x.name === "xAI")!;
          p.apiKey = xai;
          active = p;
          break;
        }
        if (id === "openai" && oa) {
          const p = providers.find((x) => x.name === "OpenAI")!;
          p.apiKey = oa;
          active = p;
          break;
        }
        if (id === "openrouter" && or) {
          const p = providers.find((x) => x.name === "OpenRouter")!;
          p.apiKey = or;
          active = p;
          break;
        }
      }
    }

    if (!active) {
      return new Response(
        JSON.stringify({ error: "Aucune clé API IA n'est configurée. Ajoutez une clé dans les paramètres du superadmin." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const content: Row[] = [
      { type: "text", text: "Voici la ou les photos du carnet de dettes. Extrais la liste des dettes au format JSON demandé." },
      ...images.map((url) => ({ type: "image_url", image_url: { url } })),
    ];

    const body: Row = {
      model: active.model,
      messages: [
        { role: "system", content: SYSTEM_PROMPT },
        { role: "user", content },
      ],
      temperature: 0.1,
      max_tokens: 2000,
    };

    const aiResponse = await fetch(active.endpoint, {
      method: "POST",
      headers: active.headers(active.apiKey),
      body: JSON.stringify(body),
    });

    if (!aiResponse.ok) {
      const errText = await aiResponse.text();
      console.error(`[credit-debt-import] ${active.name} error ${aiResponse.status}:`, errText.slice(0, 200));
      return new Response(
        JSON.stringify({ error: `Erreur de l'IA (${aiResponse.status}). Vérifiez la clé API et réessayez.` }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const aiData = (await aiResponse.json()) as Row;
    const text = extractText(aiData) || "";
    const debts = parseDebts(text);

    return new Response(
      JSON.stringify({ debts, provider: active.name, count: debts.length }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Erreur inconnue";
    console.error("[credit-debt-import] Error:", message);
    return new Response(
      JSON.stringify({ error: message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});