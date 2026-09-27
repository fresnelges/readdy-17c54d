// ─────────────────────────────────────────────────────────────
// Zifek BI — assistant IA sur les données importées.
// Public (verify_jwt:false) côté marchand : reçoit un résumé des
// données (colonnes + agrégats) et répond en langage naturel.
// Modes : insights (observations JSON) / chat (question/réponse).
// Utilise la clé IA déjà configurée dans la table `zifek`.
// ─────────────────────────────────────────────────────────────
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

interface Msg { role: string; content: string; }

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const body = await req.json();
    const mode: string = (body?.mode || 'chat').toString();
    const summary: string = (body?.summary || '').toString().slice(0, 12000);
    const question: string = (body?.question || '').toString().slice(0, 2000);
    const rawMessages: Msg[] = Array.isArray(body?.messages) ? body.messages : [];

    if (!summary) return json({ error: 'summary manquant' }, 400);

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    );

    const { data: cfg } = await supabase
      .from('zifek')
      .select('xai_api_key, openrouter_api_key, openai_api_key')
      .order('id', { ascending: true })
      .limit(1)
      .maybeSingle();

    let provider: { name: string; apiKey: string; endpoint: string; model: string } | null = null;
    if (cfg?.xai_api_key) provider = { name: 'xAI', apiKey: cfg.xai_api_key, endpoint: 'https://api.x.ai/v1/chat/completions', model: 'grok-4.6' };
    else if (cfg?.openrouter_api_key) provider = { name: 'OpenRouter', apiKey: cfg.openrouter_api_key, endpoint: 'https://openrouter.ai/api/v1/chat/completions', model: 'openai/gpt-4o-mini' };
    else if (cfg?.openai_api_key) provider = { name: 'OpenAI', apiKey: cfg.openai_api_key, endpoint: 'https://api.openai.com/v1/chat/completions', model: 'gpt-4o-mini' };

    if (!provider) return json({ error: 'Aucune clé IA configurée.', reply: "L'assistant IA n'est pas configuré." });

    const baseSystem =
      `Tu es l'analyste Business Intelligence de la plateforme Zifek. Tu réponds en FRANÇAIS, de façon claire, concise et professionnelle. ` +
      `Tu t'appuies UNIQUEMENT sur les données fournies ci-dessous. Tu n'inventes jamais de chiffre. ` +
      `Tu distingues toujours explicitement ce qui est OBSERVÉ (un fait issu des données) de ce qui est une INTERPRÉTATION.\n\n` +
      `DONNÉES DISPONIBLES :\n${summary}`;

    let messages: Msg[] = [];

    if (mode === 'insights') {
      messages = [
        { role: 'system', content: `${baseSystem}\n\nGénère 4 à 6 observations utiles sur ces données. Réponds UNIQUEMENT par un tableau JSON : [{"title":"...","detail":"..."}] sans texte autour.` },
        { role: 'user', content: 'Analyse ces données et donne les tendances, anomalies et points clés.' },
      ];
    } else {
      const history = rawMessages
        .filter((m) => m && (m.role === 'user' || m.role === 'assistant'))
        .slice(-8)
        .map((m) => ({ role: m.role, content: String(m.content || '').slice(0, 2000) }));
      messages = [{ role: 'system', content: baseSystem }, ...history];
      if (question) messages.push({ role: 'user', content: question });
      if (messages.length === 1) messages.push({ role: 'user', content: 'Bonjour' });
    }

    const res = await fetch(provider.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${provider.apiKey}` },
      body: JSON.stringify({ model: provider.model, messages, temperature: 0.5, max_tokens: 1200 }),
    });

    if (!res.ok) {
      const t = await res.text();
      throw new Error(`${provider.name} ${res.status}: ${t.slice(0, 200)}`);
    }
    const data = await res.json();
    const reply: string = data?.choices?.[0]?.message?.content || "Je n'ai pas pu analyser les données.";

    if (mode === 'insights') {
      let insights: { title: string; detail: string }[] = [];
      try {
        const m = reply.match(/\[[\s\S]*\]/);
        const parsed = JSON.parse(m ? m[0] : reply);
        if (Array.isArray(parsed)) insights = parsed.map((i) => ({ title: String(i?.title || ''), detail: String(i?.detail || '') }));
      } catch {
        insights = [{ title: 'Analyse', detail: reply }];
      }
      return json({ insights, provider: provider.name });
    }

    return json({ reply, provider: provider.name });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erreur inconnue';
    console.error('[bi-ai]', message);
    return json({ error: message, reply: "Désolé, une erreur est survenue pendant l'analyse." }, 200);
  }
});
