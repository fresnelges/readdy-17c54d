import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const MAX_ROWS_PER_TABLE = 20000;
const PAGE_SIZE = 1000;

interface ColumnMeta {
  name: string;
  data_type: string;
  udt_name: string;
  is_nullable: boolean;
  col_default: string | null;
  max_length: number | null;
}
interface TableMeta {
  name: string;
  columns: ColumnMeta[];
  primary_key: string[];
  row_count: number;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnySupabase = any;

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

const PG_UDT: Record<string, string> = {
  int2: 'smallint', int4: 'integer', int8: 'bigint',
  float4: 'real', float8: 'double precision', numeric: 'numeric',
  bool: 'boolean', text: 'text', varchar: 'varchar', bpchar: 'char',
  timestamp: 'timestamp', timestamptz: 'timestamp with time zone',
  date: 'date', time: 'time', timetz: 'time with time zone',
  json: 'json', jsonb: 'jsonb', uuid: 'uuid', bytea: 'bytea',
  money: 'money', interval: 'interval', inet: 'inet', cidr: 'cidr', macaddr: 'macaddr',
};

function pgType(col: ColumnMeta): string {
  const udt = String(col.udt_name || '');
  const dt = String(col.data_type || '');
  if (dt === 'ARRAY' || udt.startsWith('_')) {
    const base = PG_UDT[udt.slice(1)] || udt.slice(1) || 'text';
    return `${base}[]`;
  }
  let t = PG_UDT[udt];
  if (!t) t = dt === 'USER-DEFINED' ? udt : (udt || dt || 'text');
  if ((udt === 'varchar' || udt === 'bpchar') && col.max_length) return `${t}(${col.max_length})`;
  return t;
}

function mysqlType(col: ColumnMeta): string {
  const udt = String(col.udt_name || '');
  const dt = String(col.data_type || '');
  if (udt.startsWith('_') || dt === 'ARRAY') return 'TEXT';
  switch (udt) {
    case 'int2': return 'SMALLINT';
    case 'int4': return 'INT';
    case 'int8': return 'BIGINT';
    case 'float4': return 'FLOAT';
    case 'float8': return 'DOUBLE';
    case 'numeric': return 'DECIMAL(30,10)';
    case 'bool': return 'TINYINT(1)';
    case 'text': return 'TEXT';
    case 'varchar': return col.max_length ? `VARCHAR(${col.max_length})` : 'TEXT';
    case 'bpchar': return col.max_length ? `CHAR(${col.max_length})` : 'CHAR(1)';
    case 'timestamp':
    case 'timestamptz': return 'DATETIME';
    case 'date': return 'DATE';
    case 'time':
    case 'timetz': return 'TIME';
    case 'json':
    case 'jsonb': return 'JSON';
    case 'uuid': return 'CHAR(36)';
    case 'bytea': return 'LONGBLOB';
    default: return 'TEXT';
  }
}

function pgLiteral(v: unknown): string {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : 'NULL';
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
  return `'${s.replace(/'/g, "''")}'`;
}

function mysqlLiteral(v: unknown): string {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : 'NULL';
  if (typeof v === 'boolean') return v ? '1' : '0';
  const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
  return `'${s.replace(/\\/g, '\\\\').replace(/'/g, "''")}'`;
}

function csvEscape(v: unknown): string {
  if (v === null || v === undefined) return '';
  const s = typeof v === 'object' ? JSON.stringify(v) : String(v);
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

async function fetchAllRows(admin: AnySupabase, table: string): Promise<unknown[]> {
  const all: unknown[] = [];
  let from = 0;
  while (all.length < MAX_ROWS_PER_TABLE) {
    const to = from + PAGE_SIZE - 1;
    const { data, error } = await admin.from(table).select('*').range(from, to);
    if (error) throw new Error(`${table}: ${error.message}`);
    if (!data || data.length === 0) break;
    all.push(...data);
    if (data.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }
  return all.slice(0, MAX_ROWS_PER_TABLE);
}

function buildPostgres(tables: TableMeta[], data: Record<string, unknown[]>): string {
  const out: string[] = [
    '-- ============================================================',
    '-- ZIFEK - Export PostgreSQL',
    `-- Genere le ${new Date().toISOString()}`,
    '-- Lecture seule - reimport dans un autre PostgreSQL',
    '-- ============================================================',
    '',
  ];
  for (const t of tables) {
    const cols = t.columns;
    out.push(`-- Table : ${t.name}`);
    out.push(`DROP TABLE IF EXISTS "${t.name}" CASCADE;`);
    const colDefs = cols.map((c) => {
      let def = `  "${c.name}" ${pgType(c)}`;
      if (c.col_default) def += ` DEFAULT ${c.col_default}`;
      if (!c.is_nullable) def += ' NOT NULL';
      return def;
    });
    if (t.primary_key && t.primary_key.length) {
      colDefs.push(`  PRIMARY KEY (${t.primary_key.map((k) => `"${k}"`).join(', ')})`);
    }
    out.push(`CREATE TABLE IF NOT EXISTS "${t.name}" (`);
    out.push(colDefs.join(',\n'));
    out.push(');');
    const rows = (data[t.name] || []) as Record<string, unknown>[];
    if (rows.length) {
      const colList = cols.map((c) => `"${c.name}"`).join(', ');
      for (const row of rows) {
        const values = cols.map((c) => pgLiteral(row[c.name])).join(', ');
        out.push(`INSERT INTO "${t.name}" (${colList}) VALUES (${values});`);
      }
    }
    out.push('');
  }
  return out.join('\n');
}

function buildMysql(tables: TableMeta[], data: Record<string, unknown[]>): string {
  const out: string[] = [
    '-- ============================================================',
    '-- ZIFEK - Export MySQL',
    `-- Genere le ${new Date().toISOString()}`,
    '-- ============================================================',
    'SET NAMES utf8mb4;',
    'SET FOREIGN_KEY_CHECKS = 0;',
    '',
  ];
  for (const t of tables) {
    const cols = t.columns;
    out.push(`-- Table : ${t.name}`);
    out.push(`DROP TABLE IF EXISTS \`${t.name}\`;`);
    const singleIntPk =
      t.primary_key && t.primary_key.length === 1 &&
      cols.find((c) => c.name === t.primary_key[0] && (c.udt_name === 'int4' || c.udt_name === 'int8'));
    const colDefs = cols.map((c) => {
      let def = `  \`${c.name}\` ${mysqlType(c)}`;
      if (singleIntPk && c.name === singleIntPk.name) def += ' NOT NULL AUTO_INCREMENT';
      else if (!c.is_nullable) def += ' NOT NULL';
      return def;
    });
    if (t.primary_key && t.primary_key.length) {
      colDefs.push(`  PRIMARY KEY (${t.primary_key.map((k) => `\`${k}\``).join(', ')})`);
    }
    out.push(`CREATE TABLE IF NOT EXISTS \`${t.name}\` (`);
    out.push(colDefs.join(',\n'));
    out.push(') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;');
    const rows = (data[t.name] || []) as Record<string, unknown>[];
    if (rows.length) {
      const colList = cols.map((c) => `\`${c.name}\``).join(', ');
      for (const row of rows) {
        const values = cols.map((c) => mysqlLiteral(row[c.name])).join(', ');
        out.push(`INSERT INTO \`${t.name}\` (${colList}) VALUES (${values});`);
      }
    }
    out.push('');
  }
  out.push('SET FOREIGN_KEY_CHECKS = 1;');
  return out.join('\n');
}

function buildJson(tables: TableMeta[], data: Record<string, unknown[]>, meta: boolean): string {
  const byTable: Record<string, unknown[]> = {};
  for (const t of tables) byTable[t.name] = data[t.name] || [];
  const payload: Record<string, unknown> = {
    export: 'zifek-database',
    generated_at: new Date().toISOString(),
    format: 'json',
    schema: meta ? tables : undefined,
    tables: byTable,
  };
  return JSON.stringify(payload, null, 2);
}

function buildCsvFiles(tables: TableMeta[], data: Record<string, unknown[]>): { name: string; content: string }[] {
  const files: { name: string; content: string }[] = [];
  for (const t of tables) {
    const cols = t.columns;
    const header = cols.map((c) => csvEscape(c.name)).join(',');
    const rows = (data[t.name] || []) as Record<string, unknown>[];
    const lines = rows.map((row) => cols.map((c) => csvEscape(row[c.name])).join(','));
    files.push({ name: `${t.name}.csv`, content: '\uFEFF' + [header, ...lines].join('\r\n') });
  }
  return files;
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const admin: AnySupabase = createClient(supabaseUrl, serviceKey);

    let body: Record<string, unknown> = {};
    try {
      const parsed = await req.json();
      if (parsed && typeof parsed === 'object') body = parsed as Record<string, unknown>;
    } catch {
      body = {};
    }

    const userId = Number(body.user_id);
    const email = String(body.email || '');

    if (!Number.isFinite(userId)) {
      return jsonResponse({ error: 'Non authentifie.' }, 401);
    }

    const { data: caller } = await admin
      .from('users')
      .select('id,email,typecompte,active')
      .eq('id', userId)
      .maybeSingle();

    if (!caller || (caller.typecompte !== 0 && caller.typecompte !== 1)) {
      return jsonResponse({ error: 'Acces reserve au super administrateur.' }, 403);
    }
    if (email && caller.email && email.toLowerCase() !== String(caller.email).toLowerCase()) {
      return jsonResponse({ error: 'Acces refuse.' }, 403);
    }

    const action = String(body.action || 'overview');

    const { data: schemaRaw, error: schemaErr } = await admin.rpc('admin_schema');
    if (schemaErr) throw new Error(schemaErr.message);
    const tables = (schemaRaw || []) as TableMeta[];

    if (action === 'overview') {
      return jsonResponse({
        tables: tables.map((t) => ({
          name: t.name,
          columns: t.columns,
          primary_key: t.primary_key,
          row_count: t.row_count,
        })),
        total: tables.length,
      });
    }

    if (action === 'preview') {
      const table = String(body.table || '');
      const limit = Math.min(Math.max(Number(body.limit) || 25, 1), 200);
      const meta = tables.find((t) => t.name === table);
      if (!meta) return jsonResponse({ error: 'Table introuvable.' }, 404);
      const { data, error } = await admin.from(table).select('*').limit(limit);
      if (error) throw new Error(error.message);
      return jsonResponse({ table, columns: meta.columns, rows: data || [] });
    }

    if (action === 'export') {
      const format = String(body.format || 'sql');
      const requested: string[] = Array.isArray(body.tables) && (body.tables as unknown[]).length
        ? (body.tables as unknown[]).map((x) => String(x))
        : tables.map((t) => t.name);
      const selected = tables.filter((t) => requested.includes(t.name));

      const data: Record<string, unknown[]> = {};
      for (const t of selected) {
        try {
          data[t.name] = await fetchAllRows(admin, t.name);
        } catch {
          data[t.name] = [];
        }
      }

      const stamp = new Date().toISOString().slice(0, 10);

      if (format === 'csv') {
        return jsonResponse({ format, files: buildCsvFiles(selected, data) });
      }
      if (format === 'json') {
        return jsonResponse({ format, filename: `zifek-database-${stamp}.json`, content: buildJson(selected, data, true) });
      }
      if (format === 'mysql') {
        return jsonResponse({ format, filename: `zifek-database-${stamp}.mysql.sql`, content: buildMysql(selected, data) });
      }
      return jsonResponse({ format: 'sql', filename: `zifek-database-${stamp}.sql`, content: buildPostgres(selected, data) });
    }

    return jsonResponse({ error: 'Action inconnue.' }, 400);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Erreur inconnue';
    console.error('[db-export]', message);
    return jsonResponse({ error: message }, 500);
  }
});
