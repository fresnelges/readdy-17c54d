import "jsr:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const MAX_ROWS_FALLBACK = 40;

function cellKey(r: number, c: number): string {
  return r + "," + c;
}

function sheetDocumentIdOf(raw: string | null | undefined): number | null {
  const str = (raw || "").trim();
  if (!str) return null;
  try {
    const parsed = JSON.parse(str) as Record<string, unknown>;
    const candidate = Number(parsed.sheetDocumentId ?? parsed.excelDocumentId ?? parsed.documentId);
    if (Number.isFinite(candidate) && candidate > 0) return candidate;
  } catch {
    const numeric = Number(str);
    if (Number.isFinite(numeric) && numeric > 0) return numeric;
  }
  return null;
}

function normalizeSheets(content: Record<string, unknown>) {
  const rawSheets = Array.isArray(content.sheets) ? (content.sheets as Record<string, unknown>[]) : [];
  if (rawSheets.length > 0) {
    const sheets = rawSheets.map((s, index) => {
      const cells = s.cells && typeof s.cells === "object" ? { ...(s.cells as Record<string, string>) } : {};
      return {
        id: typeof s.id === "string" ? s.id : "sheet-" + (index + 1),
        name: typeof s.name === "string" ? s.name : "Feuille " + (index + 1),
        cells,
        rows: Number(s.rows) || MAX_ROWS_FALLBACK,
        cols: Number(s.cols) || 10,
      };
    });
    return { sheets, legacy: false };
  }
  const cells = content.cells && typeof content.cells === "object"
    ? { ...(content.cells as Record<string, string>) }
    : {};
  return {
    legacy: true,
    sheets: [{
      id: "sheet-1",
      name: "Feuille 1",
      cells,
      rows: Number(content.rows) || MAX_ROWS_FALLBACK,
      cols: Number(content.cols) || 8,
    }],
  };
}

function labelKey(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "")
    .trim();
}

type Sheet = {
  id: string;
  name: string;
  cells: Record<string, string>;
  rows: number;
  cols: number;
};

function appendRow(sheet: Sheet, answers: { label: string; value: string }[], stamp: string): number {
  const cells = sheet.cells || {};
  const usedCols = Object.keys(cells).reduce((max, key) => {
    const c = Number(key.split(",")[1]);
    return Number.isFinite(c) ? Math.max(max, c) : max;
  }, -1);

  const headers: string[] = [];
  let headerCount = 0;
  for (let c = 0; c <= Math.max(usedCols, sheet.cols || 8); c += 1) {
    const value = cells[cellKey(0, c)];
    if (value && String(value).trim()) {
      headers[c] = String(value).trim();
      headerCount = Math.max(headerCount, c + 1);
    }
  }
  if (headerCount === 0) {
    const base = ["Date"].concat(answers.map((a) => a.label));
    base.forEach((label, index) => {
      cells[cellKey(0, index)] = label;
      headers[index] = label;
    });
    headerCount = base.length;
  }

  const targets = new Map<number, string>();
  answers.forEach((answer) => {
    const key = labelKey(answer.label);
    let column = -1;
    for (let i = 0; i < headers.length; i += 1) {
      if (headers[i] && labelKey(headers[i]) === key) {
        column = i;
        break;
      }
    }
    if (column < 0) {
      column = headerCount;
      cells[cellKey(0, column)] = answer.label;
      headers[column] = answer.label;
      headerCount += 1;
    }
    targets.set(column, answer.value);
  });

  let row = 1;
  for (let r = 1; r < 5000; r += 1) {
    let filled = false;
    for (let c = 0; c < Math.max(headerCount, 1); c += 1) {
      const value = cells[cellKey(r, c)];
      if (value && String(value).trim()) {
        filled = true;
        break;
      }
    }
    if (!filled) {
      row = r;
      break;
    }
    row = r + 1;
  }

  let dateColumn = -1;
  for (let i = 0; i < headers.length; i += 1) {
    if (headers[i] && labelKey(headers[i]) === "date") {
      dateColumn = i;
      break;
    }
  }
  if (dateColumn >= 0) cells[cellKey(row, dateColumn)] = stamp;
  targets.forEach((value, column) => {
    cells[cellKey(row, column)] = value;
  });

  sheet.cells = cells;
  sheet.rows = Math.max(Number(sheet.rows) || MAX_ROWS_FALLBACK, row + 4);
  sheet.cols = Math.max(Number(sheet.cols) || 8, headerCount);
  return row;
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const payload = await req.json().catch(() => null) as Record<string, unknown> | null;
    const formId = Number(payload?.formId);
    const rawAnswers = Array.isArray(payload?.answers) ? (payload?.answers as Record<string, unknown>[]) : [];
    const answers = rawAnswers
      .map((a) => ({ label: String(a?.label ?? "").trim(), value: String(a?.value ?? "").trim() }))
      .filter((a) => a.label.length > 0);

    if (!Number.isFinite(formId) || formId <= 0) {
      return new Response(JSON.stringify({ error: "formId manquant" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (answers.length === 0) {
      return new Response(JSON.stringify({ skipped: true, reason: "aucune reponse" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const { createClient } = await import("jsr:@supabase/supabase-js@2");
    const admin = createClient(supabaseUrl, serviceKey);

    const { data: form, error: formError } = await admin
      .from("forms")
      .select("id, structure, title")
      .eq("id", formId)
      .maybeSingle();
    if (formError) throw formError;
    if (!form) {
      return new Response(JSON.stringify({ skipped: true, reason: "formulaire introuvable" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const sheetDocumentId = sheetDocumentIdOf(form.structure as string | null);
    if (!sheetDocumentId) {
      return new Response(JSON.stringify({ skipped: true, reason: "aucun classeur lie" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { data: doc, error: docError } = await admin
      .from("documents")
      .select("id, content, doc_type")
      .eq("id", sheetDocumentId)
      .maybeSingle();
    if (docError) throw docError;
    if (!doc) {
      return new Response(JSON.stringify({ skipped: true, reason: "classeur supprime" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const content = (doc.content || {}) as Record<string, unknown>;
    const normalized = normalizeSheets(content);
    const stamp = new Date(Number(payload?.submittedAt) || Date.now()).toLocaleString("fr-FR");
    const row = appendRow(normalized.sheets[0], answers, stamp);

    const nextContent: Record<string, unknown> = normalized.legacy
      ? {
        ...content,
        cells: normalized.sheets[0].cells,
        rows: normalized.sheets[0].rows,
        cols: normalized.sheets[0].cols,
      }
      : {
        ...content,
        sheets: normalized.sheets,
        activeSheetId: content.activeSheetId || normalized.sheets[0].id,
      };

    const { error: updateError } = await admin
      .from("documents")
      .update({ content: nextContent, updated_at: new Date().toISOString() })
      .eq("id", sheetDocumentId);
    if (updateError) throw updateError;

    return new Response(JSON.stringify({ ok: true, documentId: sheetDocumentId, row }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erreur inconnue";
    console.error("[zifek-form-to-sheet]", message);
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});