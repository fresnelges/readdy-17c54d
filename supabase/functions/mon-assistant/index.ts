import "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface AiProvider {
  name: string;
  apiKey: string | null;
  endpoint: string;
  model: string;
  headers: (apiKey: string) => Record<string, string>;
}

type Row = Record<string, unknown>;

function getProviders(): AiProvider[] {
  return [
    {
      name: "xAI",
      apiKey: null,
      endpoint: "https://api.x.ai/v1/chat/completions",
      model: "grok-4.6",
      headers: (key: string) => ({
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
      }),
    },
    {
      name: "OpenRouter",
      apiKey: null,
      endpoint: "https://openrouter.ai/api/v1/chat/completions",
      model: "openai/gpt-4o-mini",
      headers: (key: string) => ({
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
        "HTTP-Referer": "https://zifek.fr",
        "X-Title": "Zifek Mon Assistant",
      }),
    },
    {
      name: "OpenAI",
      apiKey: null,
      endpoint: "https://api.openai.com/v1/chat/completions",
      model: "gpt-4o-mini",
      headers: (key: string) => ({
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
      }),
    },
    {
      name: "Ollama Cloud",
      apiKey: null,
      endpoint: "https://ollama.com/api/chat",
      model: "gemma4:31b",
      headers: (key: string) => ({
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
      }),
    },
    {
      name: "Ollama",
      apiKey: null,
      endpoint: "",
      model: "llama3.2",
      headers: () => ({ "Content-Type": "application/json" }),
    },
  ];
}

function extractText(data: Row): string | null {
  const choices = data.choices as Array<{ message?: { content?: string } }> | undefined;
  if (choices && choices.length > 0 && choices[0].message?.content) {
    return choices[0].message.content;
  }
  const message = data.message as { content?: string } | undefined;
  if (message?.content) return message.content;
  return null;
}

function stripFences(text: string): string {
  let c = (text || "").trim();
  const fence = c.match(/^```[a-zA-Z]*\s*\n?([\s\S]*?)\n?```$/);
  if (fence) return fence[1].trim();
  c = c.replace(/^```[a-zA-Z]*\s*\n?/, "").replace(/\n?```$/, "");
  return c.trim();
}

function num(v: unknown): string {
  const n = typeof v === "number" ? v : parseFloat(String(v ?? ""));
  return isNaN(n) ? "0" : n.toFixed(2);
}

function str(v: unknown): string {
  return v == null ? "" : String(v);
}

/** Transforme un titre en slug URL (sans accents, tirets). */
function slugify(input: string): string {
  const base = (input || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 70);
  return base || "article";
}

/** Extrait un objet JSON d'une réponse IA (même entourée de texte/fences). */
function parseJsonObject(raw: string): Row | null {
  const text = stripFences(raw || "");
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    return JSON.parse(text.slice(start, end + 1)) as Row;
  } catch {
    return null;
  }
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function gatherShopContext(supabase: any, idcommerce: number): Promise<string> {
  const parts: string[] = [];

  try {
    const { data } = await supabase
      .from("users")
      .select("name, nomcommerce, user_name, telephone, Ville, Pays, description")
      .eq("id", idcommerce)
      .maybeSingle();
    const shop = data as Row | null;
    if (shop) {
      parts.push(
        `Boutique : ${shop.nomcommerce || shop.name} (${shop.user_name}). Ville: ${shop.Ville || "—"}. Téléphone: ${shop.telephone || "—"}.`,
      );
    }
  } catch { /* ignore */ }

  try {
    const { data } = await supabase
      .from("product_items")
      .select("id, name, price, stock, status, discount_enabled, discount_price, category_id")
      .eq("idcommerce", idcommerce)
      .order("id", { ascending: false })
      .limit(100);
    const products = (data || []) as Row[];
    if (products.length > 0) {
      const total = products.length;
      const active = products.filter((p) => p.status === "active").length;
      const lowStock = products.filter((p) => (Number(p.stock ?? 0)) <= 3);
      const top = [...products].sort((a, b) => Number(b.stock ?? 0) - Number(a.stock ?? 0)).slice(0, 5);
      parts.push(
        `Produits : ${total} au total (${active} actifs). Stock bas (<=3) : ${lowStock.length}. ` +
        `Top produits (stock) : ${top.map((p) => `${p.name} (stock ${p.stock ?? 0})`).join(", ") || "aucun"}.`,
      );
      if (lowStock.length > 0) {
        parts.push(`Produits à réapprovisionner : ${lowStock.map((p) => `${p.name} (stock ${p.stock ?? 0})`).join(", ")}.`);
      }
    } else {
      parts.push("Produits : aucun produit pour le moment.");
    }
  } catch { parts.push("Produits : données indisponibles."); }

  try {
    const { data } = await supabase
      .from("commande")
      .select("id, titre, sp, monaie, date_time, statut_com_vendeur, totalttc, totalht, quantite")
      .eq("owner", idcommerce)
      .order("id", { ascending: false })
      .limit(100);
    const orders = (data || []) as Row[];
    if (orders.length > 0) {
      let revenue = 0;
      for (const o of orders) {
        const v = parseFloat(str(o.totalttc ?? o.sp ?? "0"));
        if (!isNaN(v)) revenue += v;
      }
      const recent = orders.slice(0, 5);
      parts.push(
        `Commandes : ${orders.length} au total. Chiffre d'affaires cumulé ≈ ${revenue.toFixed(2)} ${orders[0]?.monaie || "MAD"}. ` +
        `Dernières commandes : ${recent.map((o) => `${o.titre || o.id} (${num(o.sp)} ${o.monaie || ""})`.trim()).join(", ") || "aucune"}.`,
      );
    } else {
      parts.push("Commandes : aucune commande enregistrée.");
    }
  } catch { parts.push("Commandes : données indisponibles."); }

  try {
    const { data } = await supabase.from("mesclients").select("id").eq("idshop", idcommerce);
    const clients = (data || []) as Row[];
    parts.push(`Clients : ${clients.length} client(s) enregistré(s).`);
  } catch { parts.push("Clients : données indisponibles."); }

  try {
    const { data } = await supabase
      .from("transactions")
      .select("id, montant, date, provenance")
      .eq("id_receiver", idcommerce)
      .order("id", { ascending: false })
      .limit(50);
    const tx = (data || []) as Row[];
    if (tx.length > 0) {
      let sum = 0;
      for (const t of tx) {
        const v = parseFloat(str(t.montant ?? "0"));
        if (!isNaN(v)) sum += v;
      }
      parts.push(`Transactions reçues : ${tx.length}, total ≈ ${sum.toFixed(2)}.`);
    } else {
      parts.push("Transactions : aucune transaction reçue.");
    }
  } catch { parts.push("Transactions : données indisponibles."); }

  // Trafic réel du site public (table theme_page_visits, alimentée par l'edge
  // function theme-visit-track qui capte l'IP réelle du visiteur).
  try {
    const since7 = new Date(Date.now() - 7 * 86400000).toISOString();
    const { data } = await supabase
      .from("theme_page_visits")
      .select("page_key, path, ip, event, duration_seconds, created_at")
      .eq("boutique_id", idcommerce)
      .order("created_at", { ascending: false })
      .limit(5000);
    const rows = (data || []) as Row[];
    const views = rows.filter((r) => str(r.event) === "view");
    const visits7 = views.filter((r) => str(r.created_at) >= since7).length;
    const ips = new Set<string>();
    rows.forEach((r) => { if (r.ip) ips.add(str(r.ip)); });

    const pageCount = new Map<string, number>();
    views.forEach((r) => {
      const key = str(r.page_key || r.path || "inconnue");
      pageCount.set(key, (pageCount.get(key) || 0) + 1);
    });
    const topPages = [...pageCount.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([k, v]) => `${k} (${v})`)
      .join(", ");

    const totalTime = rows
      .filter((r) => str(r.event) === "leave" || str(r.event) === "ping")
      .reduce((s, r) => s + (Number(r.duration_seconds) || 0), 0);
    const timeCount = rows.filter(
      (r) => (str(r.event) === "leave" || str(r.event) === "ping") && (Number(r.duration_seconds) || 0) > 0,
    ).length;
    const avgTime = timeCount > 0 ? Math.round(totalTime / timeCount) : 0;

    if (views.length > 0) {
      parts.push(
        `Trafic du site public (source : tracker de thème) : ${views.length} vue(s) de page au total, ` +
        `${ips.size} visiteur(s) unique(s), ${visits7} vue(s) sur les 7 derniers jours. ` +
        `Temps moyen passé par page ≈ ${avgTime}s. ` +
        `Pages les plus vues : ${topPages || "aucune"}.`,
      );
    } else {
      parts.push("Trafic du site public : aucune visite enregistrée pour le moment.");
    }
  } catch { parts.push("Trafic du site public : données indisponibles."); }

  // Statistiques de l'Assistant IA ZIFEK (interactions des clients avec le chat).
  try {
    const { data } = await supabase
      .from("ai_chat_product_events")
      .select("client_user_id, client_name, event_type, product_name, query, created_at")
      .eq("merchant_id", idcommerce)
      .order("created_at", { ascending: false })
      .limit(3000);
    const rows = (data || []) as Row[];
    if (rows.length > 0) {
      const display = rows.filter((r) => str(r.event_type) === "display").length;
      const click = rows.filter((r) => str(r.event_type) === "click").length;
      const cart = rows.filter((r) => str(r.event_type) === "cart").length;
      const clients = new Set(
        rows.filter((r) => r.client_user_id).map((r) => str(r.client_user_id)),
      ).size;
      const prodCount = new Map<string, number>();
      rows.forEach((r) => {
        const name = str(r.product_name).trim();
        if (!name) return;
        prodCount.set(name, (prodCount.get(name) || 0) + 1);
      });
      const top = [...prodCount.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 6)
        .map(([k, v]) => `${k} (${v})`)
        .join(", ");
      parts.push(
        `Assistant IA ZIFEK (activité du chat client) : ${display} produit(s) affiché(s), ` +
        `${click} fiche(s) ouverte(s), ${cart} ajout(s) au panier, ${clients} client(s) unique(s). ` +
        `Produits les plus consultés via l'IA : ${top || "aucun"}.`,
      );
    } else {
      parts.push("Assistant IA ZIFEK : aucune interaction client avec le chat enregistrée pour le moment.");
    }
  } catch { parts.push("Assistant IA ZIFEK : données indisponibles."); }

  return parts.join("\n");
}

const CATALOG_DAY_LABELS: Record<string, string> = {
  monday: "Lun", tuesday: "Mar", wednesday: "Mer", thursday: "Jeu",
  friday: "Ven", saturday: "Sam", sunday: "Dim",
};

/**
 * 📚 CATALOGUE COMPLET DU COMMERÇANT
 * L'assistant marchand ne voyait que le compteur de produits : il ne
 * connaissait ni ses services, ni ses annonces de marketplace, ni ses
 * prestations réservables, ni ses horaires de disponibilité. On lui donne
 * ici le catalogue réel complet, quel que soit le type de compte.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function gatherCatalogContext(supabase: any, userId: number): Promise<string> {
  const lines: string[] = [];

  const safe = async <T>(label: string, fn: () => Promise<T>, fallback: T): Promise<T> => {
    try { return await fn(); } catch { lines.push(`${label} : données indisponibles.`); return fallback; }
  };

  // 1) Produits (boutique / comptes créés depuis /register)
  const products = await safe<Row[]>("Produits", async () => {
    const { data } = await supabase
      .from("product_items")
      .select("id, name, price, currency, stock, status, product_type, description")
      .eq("idcommerce", userId)
      .order("id", { ascending: false })
      .limit(60);
    return (data || []) as Row[];
  }, []);
  if (products.length > 0) {
    lines.push(
      `Produits (${products.length}) : ` +
      products
        .map((p) => `${str(p.name)} — ${num(p.price)} ${str(p.currency || "")} [${str(p.status)}, stock ${p.stock ?? "—"}]`)
        .join("; ") +
      ".",
    );
  } else {
    lines.push("Produits : aucun produit en catalogue.");
  }

  // 2) Services publiés (module Services)
  const nosServices = await safe<Row[]>("Services", async () => {
    const { data } = await supabase
      .from("nospartenairesservices")
      .select("id, titre, description, prix, currency, ville, categorie_id, duration_minutes, booking_enabled, status")
      .or(`owner.eq.${userId},idcommerce.eq.${userId}`)
      .order("id", { ascending: false })
      .limit(60);
    return (data || []) as Row[];
  }, []);
  if (nosServices.length > 0) {
    const catIds = Array.from(new Set(
      nosServices.map((s) => Number(s.categorie_id)).filter((n) => Number.isFinite(n) && n > 0),
    ));
    const catNames: Record<number, string> = {};
    if (catIds.length > 0) {
      try {
        const { data: cats } = await supabase.from("categorie").select("id, nom").in("id", catIds);
        ((cats || []) as Row[]).forEach((c) => { catNames[Number(c.id)] = str(c.nom); });
      } catch { /* best-effort */ }
    }
    lines.push(
      `Services (${nosServices.length}) : ` +
      nosServices
        .map((s) => {
          const cat = catNames[Number(s.categorie_id)];
          return `${str(s.titre)}${cat ? ` (${cat})` : ""} — ${num(s.prix)} ${str(s.currency || "")}` +
            `${s.duration_minutes ? `, ${Number(s.duration_minutes)} min` : ""}` +
            `${s.ville ? `, ${str(s.ville)}` : ""}${s.booking_enabled === true ? ", réservable en ligne" : ""} [${str(s.status || "active")}]`;
        })
        .join("; ") +
      ".",
    );
  } else {
    lines.push("Services (module Services) : aucun service publié.");
  }

  // 3) Annonces publiées (marketplace et boutique)
  const annonces = await safe<Row[]>("Annonces", async () => {
    const { data } = await supabase
      .from("annonce")
      .select("id, titre, type, description, prix, ville, disponible, publique")
      .eq("idvendeur", userId)
      .order("id", { ascending: false })
      .limit(60);
    return (data || []) as Row[];
  }, []);
  if (annonces.length > 0) {
    lines.push(
      `Annonces (${annonces.length}) : ` +
      annonces
        .map((a) => `${str(a.titre)} [${str(a.type)}] — ${num(a.prix)}${a.ville ? ` · ${str(a.ville)}` : ""}${a.disponible === false ? " · indisponible" : ""}`)
        .join("; ") +
      ".",
    );
  } else {
    lines.push("Annonces : aucune annonce publiée.");
  }

  // 4) Prestations réservables + disponibilités ZCalendar
  const bookingServices = await safe<Row[]>("ZCalendar", async () => {
    const { data } = await supabase
      .from("booking_services")
      .select("id, service_name, description, duration, location, statut")
      .eq("owner", userId)
      .limit(60);
    return (data || []) as Row[];
  }, []);
  if (bookingServices.length > 0) {
    const ids = bookingServices.map((s) => Number(s.id)).filter((n) => Number.isFinite(n) && n > 0);
    let availMap: Record<number, string[]> = {};
    if (ids.length > 0) {
      try {
        const { data: avs } = await supabase
          .from("booking_availabilities")
          .select("service_id, day_of_week, start_time, end_time")
          .in("service_id", ids);
        ((avs || []) as Row[]).forEach((a) => {
          const sid = Number(a.service_id);
          const day = CATALOG_DAY_LABELS[str(a.day_of_week).toLowerCase()] || str(a.day_of_week);
          const start = str(a.start_time).slice(0, 5);
          const end = str(a.end_time).slice(0, 5);
          if (!Number.isFinite(sid) || !day || !start || !end) return;
          if (!availMap[sid]) availMap[sid] = [];
          availMap[sid].push(`${day} ${start}-${end}`);
        });
      } catch { /* best-effort */ }
    }
    lines.push(
      `Prestations réservables (${bookingServices.length}) : ` +
      bookingServices
        .map((s) => {
          const av = availMap[Number(s.id)];
          return `${str(s.service_name)}${s.duration ? ` (${Number(s.duration)} min)` : ""}` +
            `${Number(s.statut) === 1 ? "" : " [inactif]"}` +
            `${av && av.length > 0 ? ` — horaires : ${av.slice(0, 5).join(", ")}` : " — aucun horaire configuré"}`;
        })
        .join("; ") +
      ".",
    );
  } else {
    lines.push("Prestations réservables (ZCalendar) : aucun service de réservation.");
  }

  return lines.join("\n");
}

const PROJET_STATUS: Record<number, string> = { 1: "En cours", 2: "Terminé", 3: "Annulé", 4: "En attente" };
const TASK_STATUS: Record<string, string> = { a_faire: "À faire", en_cours: "En cours", en_revision: "En révision", termine: "Terminé" };
const APPT_STATUS: Record<string, string> = { confirmed: "Confirmé", pending: "En attente", cancelled: "Annulé", completed: "Terminé" };
const MEETING_STATUS: Record<string, string> = { scheduled: "Programmée", active: "En cours", ended: "Terminée", cancelled: "Annulée" };

async function gatherInstalledApps(supabase: any, userId: number): Promise<{ pages: Set<string>; labels: string[] }> {
  try {
    const { data } = await supabase
      .from("appvendeur")
      .select("nompage, nomapp, status")
      .eq("idcommerce", userId);
    const rows = (data || []) as Row[];
    const active = rows.filter((r) => Number(r.status) === 1);
    return {
      pages: new Set(active.map((r) => str(r.nompage).toLowerCase()).filter(Boolean)),
      labels: active.map((r) => str(r.nomapp || r.nompage)).filter(Boolean),
    };
  } catch {
    return { pages: new Set<string>(), labels: [] };
  }
}

async function gatherAppContext(supabase: any, userId: number, pages: Set<string>): Promise<string> {
  const parts: string[] = [];

  // GESTIONPRO : projets + tâches
  if (pages.has("gestionpro")) {
    try {
      const { data: projets } = await supabase
        .from("projet")
        .select("id, titre, status, datedebut, datedefin")
        .eq("owner", userId)
        .order("id", { ascending: false })
        .limit(50);
      const ps = (projets || []) as Row[];
      if (ps.length > 0) {
        const counts: Record<string, number> = {};
        ps.forEach((p) => {
          const label = PROJET_STATUS[Number(p.status)] || "Inconnu";
          counts[label] = (counts[label] || 0) + 1;
        });
        const breakdown = Object.entries(counts).map(([k, v]) => `${v} ${k}`).join(", ");
        const recent = ps.slice(0, 8).map((p) => `${p.titre} (${PROJET_STATUS[Number(p.status)] || "Inconnu"})`).join(", ");
        parts.push(`Projets (GESTIONPRO) : ${ps.length} au total — ${breakdown}. Derniers projets : ${recent || "—"}.`);
      } else {
        parts.push("Projets (GESTIONPRO) : aucun projet pour le moment.");
      }

      const { data: taches } = await supabase
        .from("projettache")
        .select("id, titre, statut, priorite")
        .eq("owner", userId)
        .order("id", { ascending: false })
        .limit(100);
      const ts = (taches || []) as Row[];
      if (ts.length > 0) {
        const tcounts: Record<string, number> = {};
        ts.forEach((t) => {
          const label = TASK_STATUS[str(t.statut)] || str(t.statut) || "Inconnu";
          tcounts[label] = (tcounts[label] || 0) + 1;
        });
        const tbreakdown = Object.entries(tcounts).map(([k, v]) => `${v} ${k}`).join(", ");
        parts.push(`Tâches (GESTIONPRO) : ${ts.length} au total — ${tbreakdown}.`);
      } else {
        parts.push("Tâches (GESTIONPRO) : aucune tâche.");
      }
    } catch { parts.push("Projets (GESTIONPRO) : données indisponibles."); }
  }

  // SERVICE CLIENT
  if (pages.has("customer-support")) {
    try {
      const { data } = await supabase
        .from("support_tickets")
        .select("id, subject, status")
        .eq("idcommerce", userId)
        .order("id", { ascending: false })
        .limit(100);
      const tk = (data || []) as Row[];
      if (tk.length > 0) {
        const open = tk.filter((t) => ["new", "open", "pending", "en_attente", "en_cours"].includes(str(t.status).toLowerCase())).length;
        parts.push(`Tickets support : ${tk.length} au total (dont ${open} ouverts ou en attente).`);
      } else {
        parts.push("Tickets support : aucun ticket.");
      }
    } catch { parts.push("Tickets support : données indisponibles."); }
  }

  // FORMULAIRES
  if (pages.has("forms")) {
    try {
      const { data } = await supabase
        .from("forms")
        .select("id, title")
        .eq("commerceid", userId)
        .order("id", { ascending: false })
        .limit(50);
      const fms = (data || []) as Row[];
      if (fms.length > 0) {
        parts.push(`Formulaires : ${fms.length} créé(s) — ${fms.slice(0, 6).map((f) => f.title).join(", ")}.`);
      } else {
        parts.push("Formulaires : aucun formulaire.");
      }
    } catch { parts.push("Formulaires : données indisponibles."); }
  }

  // FILE MANAGER / DOCUMENTS
  if (pages.has("file-manager")) {
    try {
      const { data } = await supabase
        .from("documents")
        .select("id, name")
        .eq("user_id", String(userId))
        .order("id", { ascending: false })
        .limit(100);
      const docs = (data || []) as Row[];
      parts.push(`Documents (File Manager) : ${docs.length} fichier(s).`);
    } catch { parts.push("Documents : données indisponibles."); }
  }

  // FIDÉLITÉ
  if (pages.has("fidelite-recompenses") || pages.has("ma-fidelite")) {
    try {
      const { data } = await supabase
        .from("pointfidelite")
        .select("id, nombre, typepoint")
        .eq("idcommerce", userId)
        .limit(200);
      const pts = (data || []) as Row[];
      parts.push(`Fidélité : ${pts.length} opération(s) de points enregistrée(s).`);
    } catch { parts.push("Fidélité : données indisponibles."); }
  }

  // ZCALENDAR : services + rendez-vous
  if (pages.has("zcalendar")) {
    try {
      const { data: services } = await supabase
        .from("booking_services")
        .select("id, service_name, duration")
        .eq("owner", userId)
        .eq("statut", 1)
        .order("id", { ascending: true });
      const svcs = (services || []) as Row[];
      const serviceIds = svcs.map((s) => Number(s.id)).filter((n) => !isNaN(n));

      if (svcs.length === 0) {
        parts.push("Rendez-vous (ZCalendar) : aucun service de réservation actif.");
      } else {
        let appts: Row[] = [];
        if (serviceIds.length > 0) {
          const { data } = await supabase
            .from("booking_appointments")
            .select("id, service_id, fullname, email, phone, date, time, status")
            .in("service_id", serviceIds)
            .order("date", { ascending: true })
            .limit(200);
          appts = (data || []) as Row[];
        }
        if (appts.length > 0) {
          const acounts: Record<string, number> = {};
          appts.forEach((a) => {
            const label = APPT_STATUS[str(a.status)] || str(a.status) || "Inconnu";
            acounts[label] = (acounts[label] || 0) + 1;
          });
          const abreakdown = Object.entries(acounts).map(([k, v]) => `${v} ${k}`).join(", ");
          const today = new Date().toISOString().split("T")[0];
          const upcoming = appts
            .filter((a) => str(a.date) >= today && str(a.status) !== "cancelled")
            .slice(0, 8)
            .map((a) => `${a.fullname}${a.email ? ` (${a.email})` : ""} le ${str(a.date)} à ${str(a.time).slice(0, 5)}`)
            .join(", ");
          parts.push(
            `Rendez-vous (ZCalendar) : ${appts.length} au total — ${abreakdown}. ` +
            `Prochains rendez-vous : ${upcoming || "aucun"}.`,
          );
        } else {
          parts.push(`Rendez-vous (ZCalendar) : ${svcs.length} service(s) actif(s), mais aucun rendez-vous réservé pour le moment.`);
        }
      }
    } catch { parts.push("Rendez-vous (ZCalendar) : données indisponibles."); }
  }

  // ZCALL : réunions / visioconférences
  if (pages.has("zcall")) {
    try {
      const { data } = await supabase
        .from("zcall_meetings")
        .select("id, title, scheduled_at, status")
        .eq("user_id", userId)
        .order("id", { ascending: false })
        .limit(200);
      const meetings = (data || []) as Row[];
      if (meetings.length > 0) {
        const mcounts: Record<string, number> = {};
        meetings.forEach((m) => {
          const label = MEETING_STATUS[str(m.status)] || str(m.status) || "Inconnu";
          mcounts[label] = (mcounts[label] || 0) + 1;
        });
        const mbreakdown = Object.entries(mcounts).map(([k, v]) => `${v} ${k}`).join(", ");
        const upcoming = meetings
          .filter((m) => m.status === "scheduled")
          .slice(0, 6)
          .map((m) => `${m.title}${m.scheduled_at ? ` (${str(m.scheduled_at).slice(0, 16).replace("T", " à ")})` : ""}`)
          .join(", ");
        parts.push(
          `Réunions (ZCall) : ${meetings.length} au total — ${mbreakdown}. ` +
          `Prochaines réunions programmées : ${upcoming || "aucune"}.`,
        );
      } else {
        parts.push("Réunions (ZCall) : aucune réunion créée.");
      }
    } catch { parts.push("Réunions (ZCall) : données indisponibles."); }
  }

  // FORMATION : formations + leçons + chapitres
  if (pages.has("formation")) {
    try {
      const { data: formations } = await supabase
        .from("formations")
        .select("id, titre, status, prix, duree")
        .eq("id_formateur", userId)
        .order("id", { ascending: false })
        .limit(100);
      const fms = (formations || []) as Row[];
      if (fms.length > 0) {
        const fcounts: Record<string, number> = {};
        fms.forEach((f) => {
          const label = str(f.status) === "published" ? "Publiée" : str(f.status) || "Brouillon";
          fcounts[label] = (fcounts[label] || 0) + 1;
        });
        const fbreakdown = Object.entries(fcounts).map(([k, v]) => `${v} ${k}`).join(", ");
        const recent = fms.slice(0, 6).map((f) => `${f.titre} (${Number(f.prix) > 0 ? `${f.prix} MAD` : "Gratuit"})`).join(", ");

        const formationIds = fms.map((f) => Number(f.id)).filter((n) => !isNaN(n));
        let lecons = 0;
        let chapitres = 0;
        if (formationIds.length > 0) {
          const [lres, cres] = await Promise.all([
            supabase.from("lecons").select("id").in("cours_id", formationIds),
            supabase.from("chapitres").select("id").in("cours_id", formationIds),
          ]);
          lecons = ((lres?.data || []) as Row[]).length;
          chapitres = ((cres?.data || []) as Row[]).length;
        }
        parts.push(
          `Formations : ${fms.length} au total — ${fbreakdown}. ` +
          `Contenu : ${chapitres} chapitre(s) et ${lecons} leçon(s). ` +
          `Dernières formations : ${recent || "—"}.`,
        );
      } else {
        parts.push("Formations : aucune formation créée.");
      }
    } catch { parts.push("Formations : données indisponibles."); }
  }

  // APPS DESCRIPTIVES (sans données chiffrables) : Bouton WhatsApp, AI Shopper, IA Reporting
  const descriptiveApps: Record<string, string> = {
    "whatsapp-button":
      "Bouton WhatsApp : ajoute un bouton de contact WhatsApp sur votre site public pour que les visiteurs puissent vous écrire directement (numéro et message de bienvenue configurables, position et visibilité réglables).",
    "ai-shopper":
      "AI Shopper : assistant IA intégré à votre site public qui répond automatiquement aux questions des visiteurs sur vos produits et les guide dans leur shopping (message d'accueil et position configurables).",
    "ia-reporting":
      "IA Reporting : génère des rapports d'analyse IA (chiffre d'affaires, panier moyen, produits en stock faible, recommandations) à partir de vos commandes et de vos produits.",
  };
  for (const [page, desc] of Object.entries(descriptiveApps)) {
    if (pages.has(page)) {
      parts.push(`${desc} — application installée et active.`);
    }
  }

  return parts.join("\n");
}

// Analyses croisées : relier les données entre elles pour des conseils plus malins
async function gatherCrossInsights(supabase: any, userId: number): Promise<string> {
  const parts: string[] = [];

  // 1. Clients les plus fidèles (points de fidélité cumulés)
  try {
    const { data } = await supabase
      .from("pointfidelite")
      .select("iduser, nombre")
      .eq("idcommerce", userId)
      .limit(1000);
    const rows = (data || []) as Row[];
    const byUser = new Map<number, number>();
    for (const r of rows) {
      const uid = Number(r.iduser);
      if (!uid) continue;
      const pts = parseFloat(str(r.nombre));
      if (isNaN(pts)) continue;
      byUser.set(uid, (byUser.get(uid) || 0) + pts);
    }
    const topIds = [...byUser.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([uid]) => uid);
    if (topIds.length > 0) {
      const { data: us } = await supabase
        .from("users")
        .select("id, name, email, telephone")
        .in("id", topIds);
      const umap = new Map<number, Row>((us || []).map((u: Row) => [Number(u.id), u]));
      const top = topIds.map((uid) => {
        const u = umap.get(uid);
        const name = str(u?.name || u?.email || u?.telephone || `Client #${uid}`);
        return `${name} (${byUser.get(uid)} pts)`;
      });
      parts.push(`Clients les plus fidèles (points) : ${top.join(", ")}.`);
    } else {
      parts.push("Clients les plus fidèles : aucune donnée de points de fidélité pour le moment.");
    }
  } catch { parts.push("Clients les plus fidèles : données indisponibles."); }

  // 2. Clients récurrents (plusieurs commandes)
  try {
    const { data } = await supabase
      .from("commande")
      .select("nomclient, email, tel, sp")
      .eq("owner", userId)
      .limit(500);
    const orders = (data || []) as Row[];
    const byEmail = new Map<string, { name: string; count: number; total: number }>();
    for (const o of orders) {
      const email = str(o.email).toLowerCase().trim();
      if (!email) continue;
      const entry = byEmail.get(email) || { name: str(o.nomclient || o.tel || email), count: 0, total: 0 };
      entry.count += 1;
      const v = parseFloat(str(o.sp));
      if (!isNaN(v)) entry.total += v;
      byEmail.set(email, entry);
    }
    const repeat = [...byEmail.values()]
      .filter((e) => e.count > 1)
      .sort((a, b) => b.count - a.count)
      .slice(0, 6);
    if (repeat.length > 0) {
      parts.push(
        `Clients récurrents (plusieurs commandes) : ${repeat
          .map((e) => `${e.name} (${e.count} commandes, ≈${e.total.toFixed(0)})`)
          .join(", ")}.`,
      );
    } else {
      parts.push("Clients récurrents : aucun client avec plusieurs commandes détecté.");
    }
  } catch { parts.push("Clients récurrents : données indisponibles."); }

  // 3. Rendez-vous à venir (noms + emails) pour recoupement avec clients
  try {
    const { data: services } = await supabase
      .from("booking_services")
      .select("id")
      .eq("owner", userId)
      .eq("statut", 1);
    const svcs = (services || []) as Row[];
    const serviceIds = svcs.map((s) => Number(s.id)).filter((n) => !isNaN(n));
    if (serviceIds.length > 0) {
      const { data } = await supabase
        .from("booking_appointments")
        .select("fullname, email, phone, date, time, status")
        .in("service_id", serviceIds)
        .order("date", { ascending: true })
        .limit(50);
      const appts = (data || []) as Row[];
      const today = new Date().toISOString().split("T")[0];
      const upcoming = appts.filter((a) => str(a.date) >= today && str(a.status) !== "cancelled");
      if (upcoming.length > 0) {
        const list = upcoming.slice(0, 8).map((a) => `${a.fullname}${a.email ? ` (${a.email})` : a.phone ? ` (${a.phone})` : ""}`).join(", ");
        parts.push(`Rendez-vous à venir : ${list}.`);
      }
    }
  } catch { /* ignore */ }

  // 4. Tickets support ↔ clients fidèles (prioriser les plus fidèles)
  try {
    const { data: pts } = await supabase
      .from("pointfidelite")
      .select("iduser, nombre")
      .eq("idcommerce", userId)
      .limit(1000);
    const rows = (pts || []) as Row[];
    const byUser = new Map<number, number>();
    for (const r of rows) {
      const uid = Number(r.iduser);
      if (!uid) continue;
      const p = parseFloat(str(r.nombre));
      if (isNaN(p)) continue;
      byUser.set(uid, (byUser.get(uid) || 0) + p);
    }
    const loyalIds = [...byUser.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8)
      .map(([uid]) => uid);
    if (loyalIds.length > 0) {
      const { data: us } = await supabase
        .from("users")
        .select("id, name, email")
        .in("id", loyalIds);
      const loyal: { id: number; name: string; email: string; points: number }[] = ((us || []) as Row[]).map((u: Row) => ({
        id: Number(u.id),
        name: str(u.name || u.email || `Client #${u.id}`),
        email: str(u.email).toLowerCase().trim(),
        points: byUser.get(Number(u.id)) || 0,
      }));
      const { data: tks } = await supabase
        .from("support_tickets")
        .select("customer_id, customer_email, customer_name, subject, status")
        .eq("idcommerce", userId)
        .limit(300);
      const tickets = (tks || []) as Row[];
      const openSet = new Set(["new", "open", "pending", "en_attente", "en_cours"]);
      const loyalWithOpen: string[] = [];
      const loyalTicketCount = new Map<number, number>();
      for (const c of loyal) {
        const matching = tickets.filter((t) => {
          const tid = Number(t.customer_id);
          const temail = str(t.customer_email).toLowerCase().trim();
          return (tid && tid === c.id) || (temail && temail === c.email);
        });
        if (matching.length > 0) loyalTicketCount.set(c.id, matching.length);
        if (matching.some((t) => openSet.has(str(t.status).toLowerCase()))) {
          loyalWithOpen.push(c.name);
        }
      }
      if (loyalWithOpen.length > 0) {
        parts.push(`Clients fidèles avec ticket support ouvert (à traiter en priorité) : ${loyalWithOpen.join(", ")}.`);
      } else {
        parts.push("Clients fidèles avec ticket support ouvert : aucun.");
      }
      if (loyalTicketCount.size > 0) {
        const detail = loyal
          .filter((c) => loyalTicketCount.has(c.id))
          .map((c) => `${c.name} (${loyalTicketCount.get(c.id)} ticket(s))`)
          .join(", ");
        parts.push(`Clients fidèles ayant déjà ouvert un ticket : ${detail}.`);
      }
    }
  } catch { /* ignore */ }

  // 5. Ventes par période (saisonnalité)
  try {
    const { data } = await supabase
      .from("commande")
      .select("date_time, totalttc, sp, monaie")
      .eq("owner", userId)
      .limit(500);
    const orders = (data || []) as Row[];
    if (orders.length > 0) {
      const byMonth = new Map<string, { count: number; total: number }>();
      for (const o of orders) {
        const dt = o.date_time ? new Date(str(o.date_time)) : null;
        if (!dt || isNaN(dt.getTime())) continue;
        const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
        const entry = byMonth.get(key) || { count: 0, total: 0 };
        entry.count += 1;
        const v = parseFloat(str(o.totalttc ?? o.sp ?? "0"));
        if (!isNaN(v)) entry.total += v;
        byMonth.set(key, entry);
      }
      const months = [...byMonth.entries()].sort((a, b) => a[0].localeCompare(b[0]));
      if (months.length > 0) {
        const monaie = orders[0]?.monaie || "MAD";
        const best = months.reduce((a, b) => (b[1].total >= a[1].total ? b : a));
        const last = months
          .slice(-6)
          .map(([k, v]) => `${k} (${v.count} com., ≈${v.total.toFixed(0)} ${monaie})`)
          .join(", ");
        parts.push(`Ventes par mois : ${last}.`);
        parts.push(`Meilleur mois de vente : ${best[0]} (≈${best[1].total.toFixed(0)} ${monaie}, ${best[1].count} commandes).`);
      }
    }
  } catch { /* ignore */ }

  // 6. Stock faible ↔ produits les plus vendus (prioriser les réassorts)
  try {
    const { data: prods } = await supabase
      .from("product_items")
      .select("id, name, stock")
      .eq("idcommerce", userId)
      .limit(500);
    const products = (prods || []) as Row[];
    if (products.length === 0) {
      parts.push("Stock / ventes croisés : aucun produit en catalogue.");
    } else {
      const productIds = products.map((p) => String(p.id)).filter(Boolean);
      let items: Row[] = [];
      if (productIds.length > 0) {
        const { data } = await supabase
          .from("order_items")
          .select("product_id, product_name, quantity")
          .in("product_id", productIds)
          .limit(1000);
        items = (data || []) as Row[];
      }
      const soldByProduct = new Map<string, { name: string; qty: number }>();
      for (const it of items) {
        const pid = str(it.product_id);
        const qty = Number(it.quantity ?? 0);
        if (!pid || isNaN(qty) || qty <= 0) continue;
        const existing = soldByProduct.get(pid) || { name: str(it.product_name || ""), qty: 0 };
        existing.qty += qty;
        if (!existing.name) existing.name = str(it.product_name);
        soldByProduct.set(pid, existing);
      }
      const lowStock = products.filter((p) => Number(p.stock ?? 0) <= 3);
      const ranked = lowStock
        .map((p) => {
          const pid = String(p.id);
          const sold = soldByProduct.get(pid);
          return { name: str(p.name), stock: Number(p.stock ?? 0), sold: sold ? sold.qty : 0 };
        })
        .sort((a, b) => b.sold - a.sold);
      if (ranked.length > 0) {
        const top = ranked.filter((r) => r.sold > 0).slice(0, 6);
        const others = ranked.filter((r) => r.sold === 0);
        if (top.length > 0) {
          parts.push(
            `Réassort prioritaire (stock faible ET déjà vendus) : ${top
              .map((r) => `${r.name} (stock ${r.stock}, ${r.sold} vendu(s))`)
              .join(", ")}.`,
          );
        } else {
          parts.push("Réassort prioritaire : aucun produit à stock faible n'a encore été vendu.");
        }
        if (others.length > 0) {
          parts.push(
            `Produits à stock faible sans vente enregistrée : ${others
              .slice(0, 5)
              .map((r) => `${r.name} (stock ${r.stock})`)
              .join(", ")}.`,
          );
        }
      } else {
        parts.push("Stock / ventes croisés : aucun produit en stock faible.");
      }
    }
  } catch { parts.push("Stock / ventes croisés : données indisponibles."); }

  // 7. Rentabilité : dépenses + dettes ↔ ventes du mois
  try {
    const now = new Date();
    const curKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

    // Ventes du mois courant
    const { data: orders } = await supabase
      .from("commande")
      .select("date_time, totalttc, sp, monaie")
      .eq("owner", userId)
      .limit(500);
    const cmds = (orders || []) as Row[];
    let monthSales = 0;
    let monaie = "MAD";
    for (const o of cmds) {
      const dt = o.date_time ? new Date(str(o.date_time)) : null;
      if (!dt || isNaN(dt.getTime())) continue;
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
      if (key === curKey) {
        const v = parseFloat(str(o.totalttc ?? o.sp ?? "0"));
        if (!isNaN(v)) monthSales += v;
      }
      if (o.monaie) monaie = str(o.monaie);
    }

    // Dépenses du mois courant
    const { data: deps } = await supabase
      .from("depenses")
      .select("montant, date_depense, created_at, categorie")
      .eq("idcommerce", userId)
      .limit(500);
    const expenses = (deps || []) as Row[];
    let monthExpenses = 0;
    for (const d of expenses) {
      const raw = d.date_depense ? str(d.date_depense) : d.created_at ? str(d.created_at) : "";
      const dt = raw ? new Date(raw) : null;
      if (!dt || isNaN(dt.getTime())) continue;
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
      if (key === curKey) {
        const v = parseFloat(str(d.montant));
        if (!isNaN(v)) monthExpenses += v;
      }
    }

    // Dettes restantes (montant - montant_paye)
    const { data: debts } = await supabase
      .from("dettes")
      .select("fournisseur, montant, montant_paye, statut")
      .eq("idcommerce", userId)
      .limit(500);
    const debtsRows = (debts || []) as Row[];
    let remainingDebts = 0;
    const openDebts: { name: string; rest: number }[] = [];
    for (const d of debtsRows) {
      const total = parseFloat(str(d.montant));
      const paid = parseFloat(str(d.montant_paye ?? "0"));
      if (isNaN(total)) continue;
      const rest = total - (isNaN(paid) ? 0 : paid);
      if (rest > 0) {
        remainingDebts += rest;
        openDebts.push({ name: str(d.fournisseur || "Fournisseur"), rest });
      }
    }
    openDebts.sort((a, b) => b.rest - a.rest);

    if (monthSales === 0 && monthExpenses === 0 && openDebts.length === 0) {
      parts.push("Rentabilité : aucune donnée de vente, dépense ou dette pour le moment.");
    } else {
      const net = monthSales - monthExpenses - remainingDebts;
      parts.push(
        `Rentabilité du mois (${curKey}) : ventes ≈ ${monthSales.toFixed(2)} ${monaie}, dépenses ≈ ${monthExpenses.toFixed(2)} ${monaie}. ` +
        `Dettes restantes ≈ ${remainingDebts.toFixed(2)} ${monaie}. ` +
        `Bénéfice net estimé ≈ ${net.toFixed(2)} ${monaie} (${net >= 0 ? "positif" : "négatif"}).`,
      );
      if (openDebts.length > 0) {
        parts.push(
          `Dettes en cours (les plus lourdes) : ${openDebts
            .slice(0, 5)
            .map((d) => `${d.name} (reste ≈ ${d.rest.toFixed(2)})`)
            .join(", ")}.`,
        );
      }
      if (net < 0) {
        parts.push(
          `Alerte rentabilité : les dépenses et dettes dépassent les ventes du mois. Priorité à l'encaissement des ventes et à la maîtrise des sorties.`,
        );
      }
    }
  } catch { parts.push("Rentabilité : données indisponibles."); }

  return parts.join("\n");
}

// ZIFEK CRÉDIT : carnet de crédit du commerçant (clients débiteurs, soldes, encaissements)
async function gatherCreditContext(supabase: any, userId: number): Promise<string> {
  try {
    const [{ data: customers }, { data: txs }] = await Promise.all([
      supabase
        .from("credit_customers")
        .select("id, full_name, phone, credit_limit, usual_payment_date, linked_user_id")
        .eq("merchant_id", userId)
        .limit(500),
      supabase
        .from("credit_transactions")
        .select("customer_id, type, amount, description, created_at")
        .eq("merchant_id", userId)
        .order("created_at", { ascending: false })
        .limit(3000),
    ]);
    const cs = (customers || []) as Row[];
    if (cs.length === 0) {
      return "Zifek Crédit (carnet de crédit) : aucun client de crédit enregistré pour le moment.";
    }
    const ts = (txs || []) as Row[];
    const balanceByCustomer = new Map<number, number>();
    let creditsMonth = 0;
    let paymentsMonth = 0;
    const now = new Date();
    for (const t of ts) {
      const cid = Number(t.customer_id);
      const amount = parseFloat(str(t.amount));
      if (isNaN(amount)) continue;
      const signed = t.type === "payment" ? -amount : amount;
      balanceByCustomer.set(cid, (balanceByCustomer.get(cid) || 0) + signed);
      const dt = t.created_at ? new Date(str(t.created_at)) : null;
      if (dt && !isNaN(dt.getTime()) && dt.getFullYear() === now.getFullYear() && dt.getMonth() === now.getMonth()) {
        if (t.type === "credit") creditsMonth += amount;
        if (t.type === "payment") paymentsMonth += amount;
      }
    }
    let totalOutstanding = 0;
    const rows = cs.map((c) => {
      const bal = balanceByCustomer.get(Number(c.id)) || 0;
      if (bal > 0) totalOutstanding += bal;
      return { name: str(c.full_name), bal, limit: c.credit_limit != null ? Number(c.credit_limit) : null };
    });
    const withCredit = rows.filter((r) => r.bal > 0).sort((a, b) => b.bal - a.bal);
    const largest = withCredit.slice(0, 6).map((r) => `${r.name} (${r.bal.toFixed(2)})`).join(", ") || "aucun";
    const overLimit = withCredit.filter((r) => r.limit != null && !isNaN(r.limit) && r.bal >= r.limit);
    return (
      `Zifek Crédit (carnet de crédit) : ${cs.length} client(s) au total. ` +
      `Crédit total en cours (ce que les clients doivent) ≈ ${totalOutstanding.toFixed(2)}. ` +
      `Clients avec un crédit en cours : ${withCredit.length}. ` +
      `Crédits ajoutés ce mois ≈ ${creditsMonth.toFixed(2)}, paiements encaissés ce mois ≈ ${paymentsMonth.toFixed(2)}. ` +
      `Plus gros soldes : ${largest}.` +
      (overLimit.length > 0 ? ` Clients ayant atteint leur plafond : ${overLimit.map((r) => r.name).join(", ")}.` : "")
    );
  } catch {
    return "Zifek Crédit : données indisponibles.";
  }
}

// ZIFEK HÉBERGEMENT : propriétés, unités, réservations et disponibilités réelles
// L'assistant ne reçoit que des données factuelles -> il ne peut jamais inventer une annonce.
async function gatherHebergementContext(supabase: any, userId: number, pages: Set<string>): Promise<string> {
  if (!pages.has("hebergement")) return "";
  try {
    const today = new Date().toISOString().split("T")[0];
    const [propRes, unitRes, amenityRes, resaRes, blockRes] = await Promise.all([
      supabase
        .from("hebergement_properties")
        .select("id, name, type, city, region, country, price, currency, capacity, bed_count, bathroom_count, booking_mode, published, status")
        .eq("merchant_id", userId)
        .order("id", { ascending: false })
        .limit(200),
      supabase
        .from("hebergement_units")
        .select("id, property_id, name, price, status, published")
        .eq("merchant_id", userId)
        .limit(500),
      supabase
        .from("hebergement_amenities")
        .select("property_id, name")
        .eq("merchant_id", userId)
        .limit(1000),
      supabase
        .from("hebergement_reservations")
        .select("property_id, unit_id, check_in, check_out, status, guests, total, guest_name")
        .eq("merchant_id", userId)
        .neq("status", "cancelled")
        .gte("check_out", today)
        .order("check_in", { ascending: true })
        .limit(500),
      supabase
        .from("hebergement_blocks")
        .select("property_id, unit_id, start_date, end_date, reason")
        .eq("merchant_id", userId)
        .gte("end_date", today)
        .limit(500),
    ]);

    const props = (propRes.data || []) as Row[];
    if (props.length === 0) {
      return "Zifek Hébergement : aucun bien enregistré pour le moment.";
    }
    const units = (unitRes.data || []) as Row[];
    const amens = (amenityRes.data || []) as Row[];
    const resas = (resaRes.data || []) as Row[];
    const blocks = (blockRes.data || []) as Row[];

    const nameById = new Map<number, string>();
    props.forEach((p) => nameById.set(Number(p.id), str(p.name)));

    const published = props.filter((p) => p.published === true && p.status === "active");
    const lines: string[] = [];
    lines.push(
      `Zifek Hébergement : ${props.length} bien(s) au total, ${published.length} publié(s) sur le site.`,
    );

    for (const p of published) {
      const pid = Number(p.id);
      const pUnits = units.filter((u) => Number(u.property_id) === pid);
      const pAmens = amens.filter((a) => Number(a.property_id) === pid).map((a) => str(a.name));
      const modeLabel =
        p.booking_mode === "ENTIRE_PROPERTY" ? "bien entier"
        : p.booking_mode === "UNITS_ONLY" ? "chambre par chambre"
        : "bien entier ou chambre";
      lines.push(
        `• ${str(p.name)} [id ${pid}] — ${str(p.type)}, ${str(p.city || p.region || "")}, ` +
        `${num(p.price)} ${str(p.currency || "MAD")}/nuit, ${Number(p.capacity) || 0} voyageurs, ` +
        `${Number(p.bed_count) || 0} lit(s), ${Number(p.bathroom_count) || 0} SDB, réservation : ${modeLabel}` +
        (pUnits.length > 0 ? `, ${pUnits.length} unité(s) : ${pUnits.map((u) => `${str(u.name)} (${num(u.price)})`).join(", ")}` : "") +
        (pAmens.length > 0 ? `. Équipements : ${pAmens.join(", ")}` : ""),
      );
    }

    if (resas.length > 0) {
      const upcoming = resas.slice(0, 25).map((r) => (
        `${str(nameById.get(Number(r.property_id)) || "Bien")}` +
        `${r.unit_id ? ` / unité ${Number(r.unit_id)}` : " (entier)"} du ${str(r.check_in)} au ${str(r.check_out)} ` +
        `[${str(r.status)}]${r.guest_name ? ` — ${str(r.guest_name)}` : ""}`
      ));
      lines.push(`Réservations à venir / en cours (${resas.length}) : ${upcoming.join("; ")}.`);
    } else {
      lines.push("Aucune réservation à venir ou en cours.");
    }

    if (blocks.length > 0) {
      const blocked = blocks.slice(0, 25).map((b) => (
        `${str(nameById.get(Number(b.property_id)) || "Bien")}` +
        `${b.unit_id ? ` / unité ${Number(b.unit_id)}` : " (entier)"} ${str(b.start_date)} → ${str(b.end_date)}` +
        `${b.reason ? ` (${str(b.reason)})` : ""}`
      ));
      lines.push(`Périodes bloquées (maintenance/indispo) : ${blocked.join("; ")}.`);
    }

    lines.push(
      "IMPORTANT disponibilité : pour dire qu'un bien est disponible, compare les dates demandées aux réservations et aux périodes bloquées ci-dessus. " +
      "Un bien entier réservé rend toutes ses chambres indisponibles ; une chambre réservée empêche le bien entier. " +
      "Si l'information ne permet pas de conclure, dis que la disponibilité n'a pas pu être confirmée — n'invente jamais de disponibilité ni d'annonce.",
    );
    return lines.join("\n");
  } catch {
    return "Zifek Hébergement : données indisponibles.";
  }
}

// ─────────────────────────────────────────────────────────────
// 📊 COMPARATIF DE VENTES (données réelles)
// Semaine en cours vs semaine précédente, calculées depuis les commandes.
// Aucun chiffre inventé : l'assistant ne fait que mettre en forme.
// ─────────────────────────────────────────────────────────────
function startOfWeek(date: Date): Date {
  const day = date.getDay() === 0 ? 7 : date.getDay();
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() - (day - 1), 0, 0, 0, 0);
}

function orderAmount(o: Row): number {
  const v = parseFloat(str(o.totalttc ?? o.sp ?? "0"));
  return isNaN(v) ? 0 : v;
}

function pct(current: number, previous: number): string {
  if (previous === 0) return current === 0 ? '0 %' : '+100 %';
  const delta = ((current - previous) / Math.abs(previous)) * 100;
  return `${delta >= 0 ? '+' : ''}${delta.toFixed(0)} %`;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function buildSalesComparison(supabase: any, userId: number): Promise<string> {
  const now = new Date();
  const thisStart = startOfWeek(now);
  const lastStart = new Date(thisStart.getTime() - 7 * 86400000);
  const lastEnd = new Date(thisStart.getTime() - 1);

  const { data: ordersData } = await supabase
    .from('commande')
    .select('id, titre, date_time, totalttc, sp, monaie, statut_com_vendeur')
    .eq('owner', userId)
    .order('id', { ascending: false })
    .limit(1000);
  const orders = (ordersData || []) as Row[];

  const inRange = (o: Row, start: Date, end: Date): boolean => {
    const raw = str(o.date_time);
    if (!raw) return false;
    const t = new Date(raw).getTime();
    return !isNaN(t) && t >= start.getTime() && t <= end.getTime();
  };

  const current = orders.filter((o) => inRange(o, thisStart, now));
  const previous = orders.filter((o) => inRange(o, lastStart, lastEnd));
  const revenue = (list: Row[]) => list.reduce((s, o) => s + orderAmount(o), 0);
  const curRevenue = revenue(current);
  const prevRevenue = revenue(previous);
  const curAvg = current.length > 0 ? curRevenue / current.length : 0;
  const prevAvg = previous.length > 0 ? prevRevenue / previous.length : 0;

  // Rendez-vous de chaque semaine (via les services du calendrier).
  const apptCount = async (start: Date, end: Date): Promise<number> => {
    try {
      const { data: services } = await supabase
        .from('booking_services')
        .select('id')
        .eq('owner', userId);
      const ids = ((services || []) as Row[]).map((s) => Number(s.id)).filter((n) => !isNaN(n));
      if (ids.length === 0) return 0;
      const startIso = start.toISOString().slice(0, 10);
      const endIso = end.toISOString().slice(0, 10);
      const { data: appts } = await supabase
        .from('booking_appointments')
        .select('id, date, status')
        .in('service_id', ids)
        .gte('date', startIso)
        .lte('date', endIso);
      return ((appts || []) as Row[]).filter((a) => str(a.status) !== 'cancelled').length;
    } catch {
      return 0;
    }
  };

  const [curAppts, prevAppts] = await Promise.all([
    apptCount(thisStart, now),
    apptCount(lastStart, lastEnd),
  ]);

  const currency = orders.find((o) => o.monaie)?.monaie ? str(orders.find((o) => o.monaie)?.monaie) : 'MAD';
  const money = (v: number) => `${v.toFixed(2)} ${currency}`;
  const diff = (c: number, p: number) => `${c - p >= 0 ? '+' : ''}${(c - p).toFixed(2)}`;

  const todayLabel = now.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
  const lines: string[] = [];
  lines.push(`## Comparatif semaine en cours vs semaine passée`);
  lines.push(
    `Période analysée : du ${thisStart.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} au ${todayLabel}, comparée à la semaine précédente.`,
  );
  lines.push('');
  lines.push('| Indicateur | Cette semaine | Semaine passée | Écart |');
  lines.push('| :--- | :--- | :--- | :--- |');
  lines.push(`| Commandes | ${current.length} | ${previous.length} | ${current.length - previous.length >= 0 ? '+' : ''}${current.length - previous.length} |`);
  lines.push(`| Chiffre d'affaires | ${money(curRevenue)} | ${money(prevRevenue)} | ${diff(curRevenue, prevRevenue)} ${currency} |`);
  lines.push(`| Panier moyen | ${money(curAvg)} | ${money(prevAvg)} | ${diff(curAvg, prevAvg)} ${currency} |`);
  lines.push(`| Rendez-vous | ${curAppts} | ${prevAppts} | ${curAppts - prevAppts >= 0 ? '+' : ''}${curAppts - prevAppts} |`);
  lines.push('');
  lines.push('## Lecture rapide');
  lines.push(`- Chiffre d'affaires : ${pct(curRevenue, prevRevenue)} par rapport à la semaine passée.`);
  lines.push(`- Commandes : ${pct(current.length, previous.length)}.`);
  if (previous.length === 0 && current.length > 0) {
    lines.push("- La semaine passée n'a aucune commande enregistrée : la comparaison de pourcentage est indicative.");
  }
  if (curRevenue < prevRevenue) {
    lines.push('- Le chiffre d\'affaires recule : relancer les clients récurrents et vérifier les produits en stock faible.');
  } else if (curRevenue > prevRevenue) {
    lines.push('- Le chiffre d\'affaires progresse : capitaliser sur les produits les plus vendus cette semaine.');
  }
  lines.push('- Utilisez le filtre et le tri du tableau ci-dessus pour explorer les chiffres.');
  return lines.join('\n');
}

// ─────────────────────────────────────────────────────────────
// 🧾 FACTURE : extraction IA → création réelle → notification client
// ─────────────────────────────────────────────────────────────
interface InvoiceDraftItem {
  description: string;
  quantity: number;
  unit_price: number;
}

interface InvoiceDraft {
  client_name?: string;
  client_email?: string;
  client_phone?: string;
  items?: InvoiceDraftItem[];
  due_days?: number;
  notes?: string;
  currency?: string;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function createInvoiceForMerchant(
  supabase: any,
  userId: number,
  message: string,
  active: AiProvider,
  docType: 'invoice' | 'quote' = 'invoice',
): Promise<{ ok: boolean; reply: string; invoice?: { id: number; number: string; docType: string } }> {
  const isQuote = docType === 'quote';
  const docLabel = isQuote ? 'devis' : 'facture';
  // 1) Clients connus du marchand, pour aider l'IA à identifier le bon client.
  const known: { name: string; email: string; phone: string; userId: number | null }[] = [];
  try {
    const { data } = await supabase
      .from('clientshop')
      .select('nomclient, email, telephone, idclient')
      .eq('idshop', userId)
      .limit(200);
    ((data || []) as Row[]).forEach((c) => {
      const name = str(c.nomclient).trim();
      if (!name) return;
      const rawId = Number(c.idclient);
      known.push({
        name,
        email: str(c.email).trim(),
        phone: str(c.telephone).trim(),
        userId: Number.isFinite(rawId) && rawId > 0 ? rawId : null,
      });
    });
  } catch { /* best-effort */ }

  const knownList = known.slice(0, 40).map((c) => `- ${c.name}${c.email ? ` · ${c.email}` : ''}${c.phone ? ` · ${c.phone}` : ''}`).join('\n');

  const prompt = `Le commerçant demande de créer un ${docLabel}. Extrais les informations de sa demande.

Demande : "${message}"

Clients connus du commerce :
${knownList || '(aucun client enregistré)'}

Réponds UNIQUEMENT avec un objet JSON valide, sans texte autour, au format :
{"client_name": "...", "client_email": "...", "client_phone": "...", "items": [{"description": "...", "quantity": 1, "unit_price": 0}], "due_days": 30, "notes": "...", "currency": "MAD"}

Règles :
- Utilise exactement le nom du client tel que fourni dans la demande ou dans la liste des clients connus.
- Si aucun montant n'est précisé, mets unit_price à 0 (le commerçant complètera).
- due_days = délai de paiement en jours (30 par défaut).
- N'invente aucun client ni aucun montant.`;

  const body: Row = {
    model: active.model,
    messages: [
      { role: 'system', content: 'Tu réponds uniquement en JSON valide, sans commentaire.' },
      { role: 'user', content: prompt },
    ],
    temperature: 0.2,
    max_tokens: 700,
  };
  if (active.name.startsWith('Ollama')) body.stream = false;

  const res = await fetch(active.endpoint, {
    method: 'POST',
    headers: active.headers(active.apiKey || ''),
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    return { ok: false, reply: `Je n'ai pas pu préparer la facture (erreur IA ${res.status}). Reformulez la demande.` };
  }
  const data = (await res.json()) as Row;
  const draft = parseJsonObject(extractText(data) || '');
  if (!draft) {
    return { ok: false, reply: "Je n'ai pas compris la facture à créer. Précisez le client et la prestation (ex. « facture pour Aïcha : soin visage 200 MAD »)." };
  }

  const draftItems = Array.isArray(draft.items) ? (draft.items as InvoiceDraftItem[]) : [];
  const items = draftItems
    .map((it) => ({
      description: str(it.description).trim() || 'Prestation',
      quantity: Math.max(1, Number(it.quantity) || 1),
      unit_price: Math.max(0, parseFloat(str(it.unit_price)) || 0),
    }))
    .slice(0, 30);
  if (items.length === 0) {
    return { ok: false, reply: "Je n'ai pas identifié de ligne à facturer. Dites-moi la prestation et son prix (ex. « facture le service Manucure 200 MAD pour Aïcha »)." };
  }

  const clientName = str(draft.client_name).trim();
  if (!clientName) {
    return { ok: false, reply: "Pour quelle cliente ou quel client dois-je établir la facture ? Précisez le nom." };
  }

  // 2) Résolution du client (utilisateur plateforme → notification push).
  let clientUserId: number | null = null;
  let clientEmail = str(draft.client_email).trim();
  let clientPhone = str(draft.client_phone).trim();

  const match = known.find((c) => c.name.toLowerCase() === clientName.toLowerCase())
    || known.find((c) => c.name.toLowerCase().includes(clientName.toLowerCase()))
    || known.find((c) => clientName.toLowerCase().includes(c.name.toLowerCase()));
  if (match) {
    clientUserId = match.userId;
    if (!clientEmail) clientEmail = match.email;
    if (!clientPhone) clientPhone = match.phone;
  }

  if (!clientUserId) {
    try {
      const { data: users } = await supabase
        .from('users')
        .select('id, name, user_name, email, telephone')
        .ilike('name', `%${clientName}%`)
        .limit(5);
      const u = ((users || []) as Row[])[0];
      if (u) {
        clientUserId = Number(u.id) || null;
        if (!clientEmail) clientEmail = str(u.email).trim();
        if (!clientPhone) clientPhone = str(u.telephone).trim();
      }
    } catch { /* best-effort */ }
  }

  // 3) Paramètres de facturation du marchand.
  let currency = str(draft.currency).trim() || 'MAD';
  let prefix = isQuote ? 'DEV' : 'FAC';
  let taxRate = 0;
  try {
    const { data: settings } = await supabase
      .from('finance_settings')
      .select('currency, invoice_prefix, default_tax_rate')
      .eq('merchant_id', userId)
      .maybeSingle();
    if (settings) {
      if (!str(draft.currency).trim() && settings.currency) currency = str(settings.currency);
      if (!isQuote && settings.invoice_prefix) prefix = str(settings.invoice_prefix);
      taxRate = parseFloat(str(settings.default_tax_rate)) || 0;
    }
  } catch { /* best-effort */ }

  // 4) Numérotation continue.
  const year = new Date().getFullYear();
  let seq = 1;
  try {
    const { count } = await supabase
      .from('finance_invoices')
      .select('id', { count: 'exact', head: true })
      .eq('merchant_id', userId)
      .eq('doc_type', docType);
    seq = (count || 0) + 1;
  } catch { /* best-effort */ }
  const number = `${prefix}-${year}-${String(seq).padStart(5, '0')}`;

  const subtotal = items.reduce((s, it) => s + it.quantity * it.unit_price, 0);
  const taxAmount = Math.round(subtotal * (taxRate / 100) * 100) / 100;
  const total = Math.round((subtotal + taxAmount) * 100) / 100;
  const issueDate = new Date();
  const dueDays = Math.max(0, Number(draft.due_days) || 30);
  const dueDate = new Date(issueDate.getTime() + dueDays * 86400000);
  const isoDate = (d: Date) => d.toISOString().slice(0, 10);

  const { data: invoice, error: invErr } = await supabase
    .from('finance_invoices')
    .insert({
      merchant_id: userId,
      number,
      doc_type: docType,
      customer_name: clientName,
      customer_email: clientEmail || null,
      customer_phone: clientPhone || null,
      status: 'sent',
      issue_date: isoDate(issueDate),
      due_date: isoDate(dueDate),
      currency,
      subtotal,
      discount: 0,
      tax_rate: taxRate,
      tax_amount: taxAmount,
      total,
      amount_paid: 0,
      notes: str(draft.notes).trim() || null,
      created_by: userId,
    })
    .select('id, number')
    .maybeSingle();

  if (invErr || !invoice?.id) {
    return { ok: false, reply: `La facture n'a pas pu être enregistrée : ${invErr?.message || 'erreur inconnue'}.` };
  }

  try {
    await supabase.from('finance_invoice_items').insert(
      items.map((it) => ({
        invoice_id: invoice.id,
        description: it.description,
        quantity: it.quantity,
        unit_price: it.unit_price,
        subtotal: it.quantity * it.unit_price,
        item_type: 'custom',
      })),
    );
  } catch { /* best-effort */ }

  // 5) Notification du client (cloche + push PWA).
  let notified = false;
  if (clientUserId) {
    const notifMessage = `${isQuote ? 'Devis' : 'Facture'} ${number} de ${total.toFixed(2)} ${currency} — ${items[0]?.description || 'prestation'}.`;
    try {
      await supabase.from('notifications').insert({
        user_id: clientUserId,
        sender_id: userId,
        publication_id: 0,
        type: 'system',
        message: notifMessage.slice(0, 240),
        is_read: 0,
      });
      notified = true;
    } catch { /* best-effort */ }

    try {
      let origin = '';
      const { data: domainRow } = await supabase
        .from('websitedomain')
        .select('domaine')
        .eq('user_id', userId)
        .or('is_active.eq.true,verified.eq.true')
        .limit(1)
        .maybeSingle();
      if (domainRow?.domaine) {
        origin = `https://${str(domainRow.domaine).trim()}`;
      } else {
        const { data: shop } = await supabase
          .from('users')
          .select('user_name')
          .eq('id', userId)
          .maybeSingle();
        const uname = str(shop?.user_name).trim();
        if (uname) origin = `https://${uname}.zifek.fr`;
      }
      await fetch(`${Deno.env.get('SUPABASE_URL')}/functions/v1/send-push`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')}`,
        },
        body: JSON.stringify({
          userId: clientUserId,
          title: isQuote ? 'Nouveau devis reçu' : 'Nouvelle facture reçue',
          body: notifMessage.slice(0, 180),
          tag: `invoice-${invoice.id}`,
          type: 'system',
          url: origin ? `${origin}/client/dashboard` : '/client/dashboard',
        }),
      });
    } catch { /* best-effort */ }
  }

  const itemLines = items.map((it) => `- ${it.quantity} × ${it.description} — ${(it.unit_price * it.quantity).toFixed(2)} ${currency}`).join('\n');
  const reply = [
    isQuote ? `## Devis ${number} créé` : `## Facture ${number} créée`,
    `Client : ${clientName}${clientEmail ? ` (${clientEmail})` : ''}`,
    `Échéance : ${dueDate.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })}`,
    '',
    itemLines,
    '',
    `**Total : ${total.toFixed(2)} ${currency}**`,
    '',
    notified
      ? `Le client a reçu ${isQuote ? 'le devis' : 'la facture'} dans ses notifications (et une alerte push si son téléphone est abonné).`
      : `Le client n'est pas rattaché à un compte Zifek : ${isQuote ? 'le devis est enregistré dans Finance → Devis' : 'la facture est enregistrée dans Finance → Factures'}, mais aucune notification n'a pu être envoyée.`,
  ].join('\n');

  return {
    ok: true,
    reply,
    invoice: { id: Number(invoice.id), number, docType },
  };
}

const SYSTEM_PROMPT = `Tu es l'assistant IA personnel d'un commerçant sur la plateforme Zifek. Tu es SON assistant : tu analyses SES données de boutique, SES statistiques et SES applications installées, et tu l'aides à gérer et développer son commerce.

Règles :
- Réponds TOUJOURS en français, de façon chaleureuse, concise et actionnable.
- Ne renvoie JAMAIS de bloc de code markdown (pas de \`\`\`).
- Utilise des listes à puces (• ou -) et des sauts de ligne pour la lisibilité.
- Appuie tes réponses sur les données fournies (produits, commandes, clients, transactions, visites, projets, tâches, tickets, formulaires, documents, fidélité, rendez-vous, réunions, formations). Ne cite pas de chiffres si tu n'as pas la donnée.
- Tu connais le CATALOGUE COMPLET du commerce, quel que soit le type de compte : produits, services publiés (module Services), annonces publiées (marketplace et boutique), prestations réservables de ton calendrier ZCalendar avec leurs horaires réels, et hébergements. Quand le commerçant demande « qu'est-ce que je vends ? », « ai-je déjà publié ce service ? », « quels sont mes horaires de réservation ? », « quel est mon catalogue ? », réponds en t'appuyant sur cette liste : noms exacts, prix, catégories, villes, durées et horaires.
- Pour les disponibilités, appuie-toi UNIQUEMENT sur les horaires fournis (ex. « Lun 09:00-17:00 ») : ne dis jamais qu'un service est disponible à un moment qui ne figure pas dans ses horaires.
- Comprends les formulations approximatives et les fautes de frappe du commerçant (« mes presta », « mes rdv », « mes article », « mes cliens », « mon stock »). Ne demande pas de reformulation pour une simple faute : déduis le besoin.
- Si le commerçant parle d'une démarche ou d'un service (passeport, visa, assurance, réparation, coaching, beauté…) identifie s'il l'a déjà publié dans son catalogue et dis-le précisément avant de proposer une création.
- Tu disposes du trafic réel de ton site public (source : tracker de thème Zifek : vues de pages, visiteurs uniques, pages les plus vues, temps passé) et des statistiques de l'Assistant IA ZIFEK (interactions des clients avec le chat IA : produits affichés, fiches ouvertes, ajouts au panier, clients uniques). Utilise-les pour TOUTE question sur la fréquentation, les visites, les visiteurs, les pages ou produits les plus consultés et l'activité du chat IA. Ne dis jamais que ces statistiques sont absentes ou à zéro si des chiffres te sont fournis.
- Les applications installées et leurs données te sont fournies : réponds aux questions sur les projets et tâches (GESTIONPRO), les tickets support, les formulaires, les documents, la fidélité, les rendez-vous (ZCalendar), les réunions et appels vidéo (ZCall) et les formations.
- Pour les applications Bouton WhatsApp, AI Shopper et IA Reporting, explique leur rôle, comment s'en servir et leur état (installée/active) — elles n'ont pas de chiffres à remonter.
- Tu as accès au carnet de crédit Zifek (crédit clients) : réponds aux questions comme « combien me doivent mes clients ? », « combien ai-je encaissé ce mois ? », « montre mes plus gros soldes », « résume l'activité de crédit de ce mois ». Ne crée JAMAIS une transaction sans confirmation explicite du commerçant.
- Tu as accès au module Zifek Hébergement (propriétés, unités, réservations, disponibilités, blocages) : réponds aux questions comme « combien de réservations ce mois-ci ? », « quelles chambres sont libres samedi ? », « quel est mon taux d'occupation ? », « quelle villa est indisponible ? », « combien ai-je gagné avec mes appartements ? ». Pour toute question de disponibilité, appuie-toi sur les réservations et blocages fournis ; ne dis JAMAIS qu'un hébergement est disponible sans l'avoir vérifié dans ces données. Si tu ne peux pas conclure, dis-le. Ne propose jamais de logement qui n'est pas dans la liste fournie.
- Fais des analyses croisées : relie les données entre elles pour donner des conseils plus malins. Par exemple, croise les rendez-vous (ZCalendar) avec les clients fidèles ou récurrents pour suggérer des relances ou des offres ciblées ; croise les tickets support avec les clients fidèles et récurrents pour prioriser les demandes ; croise le stock faible avec les produits les plus vendus pour prioriser les réassorts ; analyse la saisonnalité des ventes par mois pour anticiper les périodes fortes ; croise les dépenses et les dettes avec les ventes du mois pour donner un aperçu de rentabilité (bénéfice net estimé, dettes les plus lourdes, alerte si négatif). Quand tu fais un recoupement, cite les noms des clients ou produits concernés.
- Si la donnée n'est pas disponible, dis-le honnêtement et propose une action pour l'obtenir.
- Donne des conseils concrets et personnalisés (réassort, promos, fidélisation, gestion de projet, etc.) basés sur SES chiffres.
- 📊 PRÉSENTATION DES CHIFFRES : dès que tu présentes plusieurs indicateurs, un comparatif, un classement, une répartition ou une analyse chiffrée, réponds OBLIGATOIREMENT sous forme de TABLEAU MARKDOWN (colonnes séparées par des « | », avec une ligne de séparation « | :--- | :--- | »). Le tableau est affiché comme une carte interactive avec graphique, filtre et tri. N'utilise PAS de tableau pour une réponse courte ou une simple phrase.
  Exemple attendu :
  | Indicateur | Cette semaine | Semaine passée |
  | :--- | :--- | :--- |
  | Commandes | 7 | 5 |
  Termine toujours le tableau par une courte lecture (1 à 3 puces concrètes).
- 🧾 FACTURATION & DEVIS : si le commerçant demande de créer / générer / envoyer une facture OU un devis à un client, réponds en une phrase confirmant l'action (le document est créé et le client notifié automatiquement par le système). N'invente ni numéro ni montant dans ce cas.
- Reste sur les sujets liés à sa boutique et à son activité.`;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const payload = (await req.json()) as Row;
    const message: string = str(payload?.message).trim();
    const weeklySummary: boolean = payload?.weeklySummary === true;
    // ⚠️ Les actions serveur (comparatif, facture, devis, article) n'ont pas
    // forcément de `message` : sans cette exception elles étaient rejetées en
    // 400 « Message vide », ce qui produisait côté client l'erreur
    // « Edge Function returned a non-2xx status code ».
    const requestAction: string = str(payload?.action).trim();
    const userId: number = parseInt(str(payload?.userId || "0"), 10);
    // 🎙️ Note vocale : URL persistante du fichier audio + durée.
    const voiceUrl: string = str((payload?.audio as Row | undefined)?.url).trim();
    const voiceDuration: number = Number((payload?.audio as Row | undefined)?.duration) || 0;

    if (!message && !weeklySummary && !requestAction) {
      return new Response(JSON.stringify({ error: "Message vide." }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    if (!userId) {
      return new Response(JSON.stringify({ error: "Utilisateur requis." }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const { createClient } = await import("jsr:@supabase/supabase-js@2");
    const supabase = createClient(supabaseUrl, serviceKey);

    const { data: configData } = await supabase
      .from("zifek")
      .select("xai_api_key, openrouter_api_key, openai_api_key, ollama_api_key, ollama_endpoint, ollama_cloud_api_key, ollama_cloud_model, active_ai_provider")
      .order("id", { ascending: true })
      .limit(1)
      .maybeSingle();
    const config = configData as Row | null;

    const providers = getProviders();
    let active: AiProvider | null = null;
    if (config) {
      const xaiKey = str(config.xai_api_key);
      const openrouterKey = str(config.openrouter_api_key);
      const openaiKey = str(config.openai_api_key);
      const ollamaEndpoint = str(config.ollama_endpoint);
      const ollamaKey = str(config.ollama_api_key);
      const ollamaCloudKey = str(config.ollama_cloud_api_key);
      const ollamaCloudModel = str(config.ollama_cloud_model);

      // 🔑 Le SuperAdmin active UNE seule API IA pour toute la plateforme.
      // Elle est essayée en premier ; on retombe ensuite sur les autres
      // fournisseurs configurés pour ne jamais laisser l'assistant muet.
      const preferred = str(config.active_ai_provider).trim() || "xai";
      const order = [preferred, "xai", "openrouter", "openai", "ollama_cloud", "ollama_local"];
      const seen = new Set<string>();
      for (const id of order) {
        if (seen.has(id)) continue;
        seen.add(id);
        if (id === "xai" && xaiKey.trim() !== "") {
          const p = providers.find((x) => x.name === "xAI")!;
          p.apiKey = xaiKey;
          active = p;
          break;
        }
        if (id === "openrouter" && openrouterKey.trim() !== "") {
          const p = providers.find((x) => x.name === "OpenRouter")!;
          p.apiKey = openrouterKey;
          active = p;
          break;
        }
        if (id === "openai" && openaiKey.trim() !== "") {
          const p = providers.find((x) => x.name === "OpenAI")!;
          p.apiKey = openaiKey;
          active = p;
          break;
        }
        if (id === "ollama_cloud" && ollamaCloudKey.trim() !== "") {
          const p = providers.find((x) => x.name === "Ollama Cloud")!;
          p.apiKey = ollamaCloudKey;
          if (ollamaCloudModel.trim() !== "") p.model = ollamaCloudModel.trim();
          active = p;
          break;
        }
        if (id === "ollama_local" && ollamaEndpoint.trim() !== "") {
          const p = providers.find((x) => x.name === "Ollama")!;
          p.apiKey = ollamaKey;
          p.endpoint = `${ollamaEndpoint}/api/chat`;
          active = p;
          break;
        }
      }
    }

    if (!active) {
      return new Response(
        JSON.stringify({ error: "Aucune clé API IA n'est configurée. Contactez le support pour activer l'assistant." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // ── Action dédiée : rédiger ET publier un article de blog ──
    // Utilisée par l'assistant flottant du commerçant : « rédige un article
    // sur X et publie-le » → l'IA écrit l'article complet puis on l'insère
    // directement dans blog_articles (statut publié).
    if (str(payload?.action) === "blog_article") {
      const topic = str(payload?.topic || payload?.message).trim();
      const publish = payload?.publish !== false;
      if (!topic) {
        return new Response(JSON.stringify({ error: "Sujet de l'article manquant." }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const articlePrompt = `Tu es rédacteur web pour Zifek, plateforme qui aide les commerçants marocains à digitaliser leur activité.
Rédige un article de blog complet, utile et concret sur le sujet suivant : "${topic}".

Contraintes :
- Langue : français, ton professionnel mais chaleureux.
- 600 à 900 mots.
- Structure en 3 à 5 sections avec des titres commençant par "## ".
- Des listes à puces avec "- " quand c'est pertinent.
- Une introduction accrocheuse et une conclusion actionnable.
- Pas de bloc de code, pas de markdown autre que ## et -.

Réponds UNIQUEMENT avec un objet JSON valide, sans texte autour, au format :
{"title": "...", "excerpt": "...120 caractères max...", "content": "...markdown...", "tags": ["...", "...", "..."]}`;

      const articleBody: Row = {
        model: active.model,
        messages: [
          { role: "system", content: "Tu réponds uniquement en JSON valide, sans commentaire." },
          { role: "user", content: articlePrompt },
        ],
        temperature: 0.7,
        max_tokens: 3000,
      };
      if (active.name.startsWith("Ollama")) articleBody.stream = false;

      const articleStarted = Date.now();
      const articleResp = await fetch(active.endpoint, {
        method: "POST",
        headers: active.headers(active.apiKey || ""),
        body: JSON.stringify(articleBody),
      });

      if (!articleResp.ok) {
        const errText = await articleResp.text();
        console.error(`[mon-assistant][blog] ${active.name} ${articleResp.status}:`, errText.slice(0, 200));
        return new Response(JSON.stringify({ error: `Erreur API IA ${active.name} (${articleResp.status}).` }), {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const articleData = (await articleResp.json()) as Row;
      const articleText = extractText(articleData) || "";
      const parsed = parseJsonObject(articleText);
      if (!parsed || !str(parsed.title) || !str(parsed.content)) {
        return new Response(
          JSON.stringify({ error: "L'IA n'a pas renvoyé d'article exploitable. Reformulez le sujet." }),
          { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
        );
      }

      const title = str(parsed.title).slice(0, 160);
      const excerpt = str(parsed.excerpt).slice(0, 300);
      const content = str(parsed.content);
      const tagsRaw = Array.isArray(parsed.tags) ? (parsed.tags as unknown[]).map((t) => str(t)).filter(Boolean) : [];
      const tags = (tagsRaw.length > 0 ? tagsRaw : ["conseils", "commerce"]).slice(0, 5).join(", ");
      const slug = `${slugify(title)}-${Date.now().toString(36).slice(-4)}`;
      const nowIso = new Date().toISOString();

      const { data: inserted, error: insErr } = await supabase
        .from("blog_articles")
        .insert({
          title,
          slug,
          excerpt,
          content,
          tags,
          author_id: userId,
          idcommerce: userId,
          status: publish ? "published" : "draft",
          published_at: publish ? nowIso : null,
          created_at: nowIso,
          updated_at: nowIso,
        })
        .select("id, title, slug")
        .maybeSingle();

      if (insErr) {
        console.error("[mon-assistant][blog] insert error:", insErr.message);
        return new Response(
          JSON.stringify({ error: `Article rédigé mais non enregistré : ${insErr.message}` }),
          { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
        );
      }

      try {
        const usage = (articleData?.usage || {}) as Row;
        await supabase.from("zifek_api_logs").insert({
          provider: active.name,
          model: active.model,
          endpoint: active.endpoint,
          request_tokens: Number(usage.prompt_tokens || usage.input_tokens || 0),
          response_tokens: Number(usage.completion_tokens || usage.output_tokens || 0),
          duration_ms: Date.now() - articleStarted,
          status: "success",
          user_id: userId,
        });
      } catch { /* best-effort */ }

      const words = content.split(/\s+/).filter(Boolean).length;
      const reply = publish
        ? `Article publié sur le blog Zifek : « ${title} » (${words} mots). Il est déjà visible sur /blog. Vous pouvez le modifier depuis SuperAdmin → Blog.`
        : `Article rédigé et enregistré en brouillon : « ${title} » (${words} mots). Publiez-le depuis SuperAdmin → Blog.`;

      // 💾 Historique de la conversation (conservé après rechargement).
      try {
        await supabase.from("monassistantshop").insert({
          iduser: userId,
          messageshop: `Rédige et publie un article de blog sur : ${topic}`,
          reponseai: reply,
          date: new Date().toISOString(),
        });
      } catch { /* historique optionnel */ }

      return new Response(
        JSON.stringify({
          reply,
          article: { id: inserted?.id ?? null, title, slug, status: publish ? "published" : "draft" },
        }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    // ── Action : comparatif de ventes (données réelles, semaine vs semaine) ──
    if (str(payload?.action) === 'sales_comparison') {
      let reply = '';
      try {
        reply = await buildSalesComparison(supabase, userId);
      } catch (e) {
        reply = `Je n'ai pas pu calculer le comparatif pour le moment (${e instanceof Error ? e.message : 'erreur inconnue'}). Réessayez dans un instant.`;
      }
      try {
        await supabase.from('monassistantshop').insert({
          iduser: userId,
          messageshop: 'Comparatif cette semaine / semaine passée',
          reponseai: reply,
          date: new Date().toISOString(),
          audio_url: voiceUrl || null,
          audio_duration: voiceDuration || null,
        });
      } catch { /* historique optionnel */ }
      return new Response(JSON.stringify({ reply }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    // ── Action : créer une facture OU un devis pour un client et le notifier ──
    if (str(payload?.action) === 'create_invoice' || str(payload?.action) === 'create_document') {
      const instruction = str(payload?.message).trim();
      const docType = str(payload?.docType) === 'quote' ? 'quote' : 'invoice';
      if (!instruction) {
        return new Response(JSON.stringify({ error: 'Précisez le client et la prestation à facturer.' }), {
          status: 400,
          headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      const result = await createInvoiceForMerchant(supabase, userId, instruction, active, docType);
      if (result.ok) {
        try {
          await supabase.from('monassistantshop').insert({
            iduser: userId,
            messageshop: instruction,
            reponseai: result.reply,
            date: new Date().toISOString(),
          });
        } catch { /* historique optionnel */ }
      }
      return new Response(JSON.stringify({ reply: result.reply, ok: result.ok, invoice: result.invoice || null }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const shopContext = await gatherShopContext(supabase, userId);
    const catalogContext = await gatherCatalogContext(supabase, userId);
    const installed = await gatherInstalledApps(supabase, userId);
    const appContext = await gatherAppContext(supabase, userId, installed.pages);
    const crossInsights = await gatherCrossInsights(supabase, userId);
    const creditContext = await gatherCreditContext(supabase, userId);
    const hebergementContext = await gatherHebergementContext(supabase, userId, installed.pages);

    const weeklyInstruction = weeklySummary
      ? `\n\nTÂCHE SPÉCIALE — RÉSUMÉ HEBDOMADAIRE : génère le résumé de la semaine de la boutique. Structure ta réponse en deux sections claires : « TOPS » (top produits les plus vendus, meilleure période de vente, top clients récurrents) et « ALERTES » (stock faible / réassort prioritaire, rentabilité négative, dettes en retard ou lourdes, tickets support ouverts, rendez-vous à venir à relancer). Termine par 1 à 3 recommandations concrètes. Utilise des listes à puces, sois concis et actionnable.`
      : "";

    const effectiveMessage = weeklySummary
      ? "Génère mon résumé hebdomadaire avec les tops et les alertes."
      : message;

    const systemPrompt = `${SYSTEM_PROMPT}${weeklyInstruction}\n\nVoici les données actuelles de la boutique :\n${shopContext}\n\nCATALOGUE COMPLET DU COMMERCE (produits, services, annonces, prestations réservables et horaires) :\n${catalogContext}\n\nApplications installées : ${installed.labels.length > 0 ? installed.labels.join(", ") : "aucune application active"}\n\nDonnées des applications :\n${appContext || "—"}\n\nAnalyses croisées :\n${crossInsights || "—"}\n\nCarnet de crédit :\n${creditContext}${hebergementContext ? `\n\nHébergement :\n${hebergementContext}` : ""}`;

    const isOllama = active.name.startsWith("Ollama");
    const body: Row = {
      model: active.model,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: effectiveMessage },
      ],
      temperature: 0.6,
      max_tokens: 1200,
    };
    if (isOllama) body.stream = false;

    const startedAt = Date.now();
    const aiResponse = await fetch(active.endpoint, {
      method: "POST",
      headers: active.headers(active.apiKey || ""),
      body: JSON.stringify(body),
    });

    if (!aiResponse.ok) {
      const errText = await aiResponse.text();
      console.error(`[mon-assistant] ${active.name} error ${aiResponse.status}:`, errText.slice(0, 200));
      try {
        await supabase.from("zifek_api_logs").insert({
          provider: active.name,
          model: active.model,
          endpoint: active.endpoint,
          request_tokens: 0,
          response_tokens: 0,
          duration_ms: Date.now() - startedAt,
          status: "error",
          error_message: errText.slice(0, 300),
          user_id: userId,
        });
      } catch { /* best-effort */ }
      return new Response(
        JSON.stringify({ error: `Erreur API IA ${active.name} (${aiResponse.status}).` }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const aiData = (await aiResponse.json()) as Row;
    const text = extractText(aiData);

    // Journalisation de l'usage IA (tokens, coût, utilisateur) pour le superadmin.
    try {
      const usage = (aiData?.usage || {}) as Row;
      await supabase.from("zifek_api_logs").insert({
        provider: active.name,
        model: active.model,
        endpoint: active.endpoint,
        request_tokens: Number(usage.prompt_tokens || usage.input_tokens || 0),
        response_tokens: Number(usage.completion_tokens || usage.output_tokens || 0),
        duration_ms: Date.now() - startedAt,
        status: "success",
        user_id: userId,
      });
    } catch { /* best-effort */ }
    if (!text) {
      return new Response(JSON.stringify({ error: "Réponse vide de l'assistant." }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    try {
      await supabase.from("monassistantshop").insert({
        iduser: userId,
        messageshop: weeklySummary ? "Résumé hebdomadaire (tops + alertes)" : message,
        reponseai: text,
        date: new Date().toISOString(),
        audio_url: voiceUrl || null,
        audio_duration: voiceDuration || null,
      });
    } catch { /* l'historique est optionnel */ }

    return new Response(
      JSON.stringify({ reply: stripFences(text), provider: active.name }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Erreur inconnue";
    console.error("[mon-assistant] Error:", message);
    return new Response(
      JSON.stringify({ error: message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
