const SEAWEEDFS_ENDPOINT = "https://seaweedfs-oriq.srv1134875.hstgr.cloud/";
const SEAWEEDFS_BUCKET = "product-media";
const ACCESS_KEY = "475EaexzEXNjXUtZFxBR";
const SECRET_KEY = "fQDZDREd3jtDsmyQ5vnGe7TjIKO8FFTq";
const REGION = "us-east-1";
const SERVICE = "s3";

function hexEncode(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function sha256(data: string | Uint8Array): Promise<string> {
  const buf = typeof data === "string" ? new TextEncoder().encode(data) : data;
  const hash = await crypto.subtle.digest("SHA-256", buf);
  return hexEncode(hash);
}

async function hmac(secret: Uint8Array, data: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey(
    "raw", secret, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data));
  return new Uint8Array(sig);
}

async function getSignatureKey(
  secretKey: string, dateStamp: string, region: string, service: string
): Promise<Uint8Array> {
  const kDate = await hmac(new TextEncoder().encode("AWS4" + secretKey), dateStamp);
  const kRegion = await hmac(kDate, region);
  const kService = await hmac(kRegion, service);
  const kSigning = await hmac(kService, "aws4_request");
  return kSigning;
}

async function signRequest(
  method: string,
  s3Path: string,
  query: string,
  headers: Record<string, string>,
  payloadHash: string,
  dateAmz: string,
  dateStamp: string,
): Promise<string> {
  const signedHeaders = Object.keys(headers)
    .map((k) => k.toLowerCase())
    .sort()
    .join(";");

  const canonicalHeaders = Object.keys(headers)
    .sort((a, b) => a.toLowerCase().localeCompare(b.toLowerCase()))
    .map((k) => `${k.toLowerCase()}:${headers[k].trim()}`)
    .join("\n") + "\n";

  const canonicalRequest = [
    method,
    s3Path,
    query,
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join("\n");

  const credentialScope = `${dateStamp}/${REGION}/${SERVICE}/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    dateAmz,
    credentialScope,
    await sha256(canonicalRequest),
  ].join("\n");

  const signingKey = await getSignatureKey(SECRET_KEY, dateStamp, REGION, SERVICE);
  const signature = hexEncode(await hmac(signingKey, stringToSign));

  return `AWS4-HMAC-SHA256 Credential=${ACCESS_KEY}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;
}

// ─────────────────────────────────────────────────────────────
// Synchronisation d'horloge (indispensable)
//
// La signature SigV4 embarque la date de la requête. SeaweedFS refuse toute
// requête dont l'heure diffère de plus de 15 minutes de la sienne
// (« RequestTimeTooSkewed »). Une montre d'appareil mal réglée bloquait donc
// TOUS les envois de fichiers — y compris le simple logo d'une boutique.
// On mesure l'écart avec une horloge serveur de confiance, puis on signe avec
// l'heure corrigée : le réglage de l'appareil du visiteur devient indifférent.
// ─────────────────────────────────────────────────────────────

const CLOCK_TTL_MS = 30 * 60 * 1000; // re-mesure toutes les 30 minutes
const MAX_TRUSTED_SKEW_MS = 24 * 60 * 60 * 1000; // au-delà, mesure jugée aberrante

let clockOffsetMs = 0;
let clockMeasuredAt = 0;
let clockProbe: Promise<void> | null = null;

/** Heure corrigée : heure de l'appareil + écart mesuré avec le serveur. */
function signedNow(): Date {
  return new Date(Date.now() + clockOffsetMs);
}

function parseServerTime(raw: string | null): number | null {
  if (!raw) return null;
  const ms = Date.parse(raw);
  return Number.isFinite(ms) ? ms : null;
}

/** Mesure l'écart avec l'horloge de SeaweedFS (en-tête Date de toute réponse). */
async function probeSeaweedClock(): Promise<number | null> {
  const url = `${SEAWEEDFS_ENDPOINT.replace(/\/$/, '')}/${SEAWEEDFS_BUCKET}?max-keys=0`;
  const before = Date.now();
  try {
    const resp = await fetch(url, { method: 'GET' });
    const headerTime = parseServerTime(resp.headers.get('date'));
    if (headerTime !== null) return headerTime - before;
    // Certaines installations renvoient l'heure dans le corps de l'erreur.
    const body = await resp.text().catch(() => '');
    const match = body.match(/<ServerTime>([^<]+)<\/ServerTime>/i);
    if (match) {
      const bodyTime = parseServerTime(match[1]);
      if (bodyTime !== null) return bodyTime - before;
    }
    return null;
  } catch {
    return null;
  }
}

/** Repli fiable : horloge du backend du site (serveurs à l'heure via NTP). */
async function probeBackendClock(): Promise<number | null> {
  const base = ((import.meta.env.VITE_PUBLIC_SUPABASE_URL as string) || '').replace(/\/+$/, '');
  if (!base) return null;
  const before = Date.now();
  try {
    const resp = await fetch(`${base}/auth/v1/health`, {
      headers: { apikey: (import.meta.env.VITE_PUBLIC_SUPABASE_ANON_KEY as string) || '' },
    });
    const headerTime = parseServerTime(resp.headers.get('date'));
    const payload = (await resp.json().catch(() => null)) as { date?: string } | null;
    const bodyTime = parseServerTime(payload?.date ?? null);
    const serverTime = bodyTime ?? headerTime;
    return serverTime === null ? null : serverTime - before;
  } catch {
    return null;
  }
}

async function measureClockOffset(force: boolean): Promise<void> {
  if (!force && clockMeasuredAt && Date.now() - clockMeasuredAt < CLOCK_TTL_MS) return;
  if (clockProbe) await clockProbe.catch(() => undefined);
  if (!force && clockMeasuredAt && Date.now() - clockMeasuredAt < CLOCK_TTL_MS) return;

  const run = (async () => {
    const offset = (await probeSeaweedClock()) ?? (await probeBackendClock());
    // Une mesure aberrante (plus d'un jour) trahit une réponse inattendue :
    // on préfère l'ignorer plutôt que de signer avec une heure fausse.
    clockOffsetMs = offset !== null && Math.abs(offset) < MAX_TRUSTED_SKEW_MS ? offset : 0;
    clockMeasuredAt = Date.now();
  })();

  clockProbe = run;
  try {
    await run;
  } finally {
    if (clockProbe === run) clockProbe = null;
  }
}

/** Envoie une requête signée avec l'heure corrigée (sans réessai). */
async function performSignedRequest(
  method: string,
  s3Path: string,
  queryString: string,
  extraHeaders: Record<string, string>,
  body: Uint8Array,
): Promise<Response> {
  const now = signedNow();
  const dateAmz = now.toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = dateAmz.slice(0, 8);
  const host = new URL(SEAWEEDFS_ENDPOINT).host;

  // Le hash du contenu n'est calculé qu'une seule fois, puis réutilisé
  // pour l'en-tête x-amz-content-sha256 ET pour la signature de la requête.
  const payloadHash = await sha256(body);

  const headers: Record<string, string> = {
    "Host": host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": dateAmz,
    ...extraHeaders,
  };

  const authorization = await signRequest(
    method, s3Path, queryString, headers, payloadHash, dateAmz, dateStamp,
  );
  headers["Authorization"] = authorization;

  const fullPath = s3Path.startsWith("/") ? s3Path : `/${SEAWEEDFS_BUCKET}${s3Path}`;
  const url = `${SEAWEEDFS_ENDPOINT.replace(/\/$/, "")}${fullPath}${queryString ? "?" + queryString : ""}`;

  return await fetch(url, {
    method,
    headers,
    body: method === "GET" || method === "HEAD" || method === "DELETE" ? undefined : body,
  });
}

async function signedFetch(
  method: string,
  s3Path: string,
  queryString: string,
  extraHeaders: Record<string, string> = {},
  body: Uint8Array = new Uint8Array(0),
): Promise<Response> {
  await measureClockOffset(false);
  const response = await performSignedRequest(method, s3Path, queryString, extraHeaders, body);

  if (response.status !== 403 && response.status !== 400) return response;

  // Signature refusée à cause de l'horloge : on re-mesure et on réessaie une fois.
  const detail = await response.clone().text().catch(() => "");
  if (!/RequestTimeTooSkewed/i.test(detail)) return response;

  await measureClockOffset(true);
  return await performSignedRequest(method, s3Path, queryString, extraHeaders, body);
}

/** Message d'erreur lisible, avec une piste concrète quand l'horloge est en cause. */
function describeStorageError(status: number, errorBody: string): Error {
  if (/RequestTimeTooSkewed/i.test(errorBody)) {
    return new Error(
      "Envoi impossible : la date de votre appareil ne correspond pas à celle du serveur de stockage. Activez la date et l'heure automatiques sur votre appareil, puis réessayez.",
    );
  }
  return new Error(`Le stockage a retourné ${status}: ${errorBody.slice(0, 200)}`);
}

export interface SeaweedFile {
  key: string;
  url: string;
  size: number;
  sizeFormatted: string;
  lastModified: string;
  folder: string;
  filename: string;
  extension: string;
  type: "image" | "video" | "other";
  /** Marqueur interne de dossier (objet `.keep` servant à matérialiser un dossier vide). */
  placeholder?: boolean;
}

/** Nom du marqueur qui matérialise un dossier vide (jamais affiché). */
const FOLDER_MARKER = '.keep';

/**
 * Crée un dossier (virtuel) dans le bucket. S3 ne connaît pas les dossiers :
 * on dépose un objet marqueur `.keep` pour que le dossier existe même vide,
 * et apparaisse donc immédiatement dans la liste.
 */
export async function createFolder(folder: string): Promise<boolean> {
  const clean = folder.replace(/^\/+|\/+$/g, '');
  if (!clean) return false;
  const objectPath = `${clean}/${FOLDER_MARKER}`;
  const s3Path = `/${SEAWEEDFS_BUCKET}/${objectPath}`;
  const resp = await signedFetch("PUT", s3Path, "", {
    "Content-Type": "application/octet-stream",
    "x-amz-acl": "public-read",
  }, new Uint8Array(0));
  return resp.ok;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} Ko`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}

// Dossier personnel d'un utilisateur dans le bucket SeaweedFS.
// Tous les fichiers Médias d'un compte vivent sous users/{userId}/...
// ce qui permet de lister par compte et de les rattacher au quota global.
export function getUserMediaFolder(userId: number): string {
  return `users/${userId}`;
}

// Nettoie le nom original pour produire une clé S3 sûre tout en restant lisible
function sanitizeFileName(fileName: string): string {
  const dotIdx = fileName.lastIndexOf('.');
  const base = dotIdx > 0 ? fileName.slice(0, dotIdx) : fileName;
  const ext = dotIdx > 0 ? fileName.slice(dotIdx + 1).toLowerCase() : 'bin';
  const clean =
    base
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-zA-Z0-9-_]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'fichier';
  return `${clean}-${crypto.randomUUID().slice(0, 6)}.${ext}`;
}

function objectUrl(objectPath: string): string {
  return `${SEAWEEDFS_ENDPOINT.replace(/\/$/, "")}/${SEAWEEDFS_BUCKET}/${objectPath}`;
}

// ─────────────────────────────────────────────────────────────
// Envoi en plusieurs parties (multipart)
//
// Un envoi en UN SEUL bloc d'une vidéo de plusieurs dizaines de Mo est
// régulièrement coupé par le réseau ou par le serveur intermédiaire : le
// navigateur affiche alors « Failed to fetch » et rien n'est envoyé.
// Au-delà de 12 Mo, on découpe donc le fichier en parties de 5 Mo, envoyées
// l'une après l'autre, puis on demande au stockage d'assembler le tout.
// Si le stockage ne prend pas en charge ce mode, on revient à l'envoi simple.
// ─────────────────────────────────────────────────────────────
const MULTIPART_THRESHOLD_BYTES = 12 * 1024 * 1024;
const MULTIPART_PART_BYTES = 5 * 1024 * 1024;

function buildQuery(pairs: Array<[string, string]>): string {
  return [...pairs]
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join("&");
}

function extractTag(xml: string, tag: string): string | null {
  const match = xml.match(new RegExp(`<${tag}>([^<]+)</${tag}>`, "i"));
  return match ? match[1].trim() : null;
}

async function uploadMultipartObject(
  s3Path: string,
  fileData: Uint8Array,
  contentType: string,
): Promise<boolean> {
  // 1. Ouverture de l'envoi en plusieurs parties
  const startResp = await signedFetch(
    "POST",
    s3Path,
    "uploads=",
    { "Content-Type": contentType, "x-amz-acl": "public-read" },
    new Uint8Array(0),
  );
  if (!startResp.ok) return false;
  const startBody = await startResp.text().catch(() => "");
  const uploadId = extractTag(startBody, "UploadId");
  if (!uploadId) return false;

  const parts: { number: number; etag: string }[] = [];
  try {
    for (let offset = 0, index = 1; offset < fileData.length; offset += MULTIPART_PART_BYTES, index += 1) {
      const slice = fileData.subarray(offset, Math.min(offset + MULTIPART_PART_BYTES, fileData.length));
      const partResp = await signedFetch(
        "PUT",
        s3Path,
        buildQuery([
          ["partNumber", String(index)],
          ["uploadId", uploadId],
        ]),
        { "Content-Type": contentType },
        slice,
      );
      if (!partResp.ok) return false;
      // Sans l'ETag renvoyé par le stockage, l'assemblage est impossible :
      // on abandonne proprement et on repasse par l'envoi simple.
      const etag = partResp.headers.get("etag");
      if (!etag) return false;
      parts.push({ number: index, etag });
    }

    if (parts.length === 0) return false;

    // 2. Assemblage final
    const completeXml =
      `<?xml version="1.0" encoding="UTF-8"?><CompleteMultipartUpload>` +
      parts
        .map((part) => `<Part><PartNumber>${part.number}</PartNumber><ETag>${part.etag}</ETag></Part>`)
        .join("") +
      `</CompleteMultipartUpload>`;

    const completeResp = await signedFetch(
      "POST",
      s3Path,
      buildQuery([["uploadId", uploadId]]),
      { "Content-Type": "application/xml" },
      new TextEncoder().encode(completeXml),
    );
    return completeResp.ok;
  } catch {
    return false;
  }
}

export async function uploadToSeaweedFS(
  fileData: Uint8Array,
  fileName: string,
  contentType: string,
  folder: string,
): Promise<string> {
  const safeName = sanitizeFileName(fileName);
  const objectPath = `${folder}/${safeName}`;
  const s3Path = `/${SEAWEEDFS_BUCKET}/${objectPath}`;
  const extraHeaders = {
    "Content-Type": contentType,
    "x-amz-acl": "public-read",
  };

  // Fichiers volumineux : découpage en parties pour éviter les coupures.
  if (fileData.length > MULTIPART_THRESHOLD_BYTES) {
    const assembled = await uploadMultipartObject(s3Path, fileData, contentType).catch(() => false);
    if (assembled) return objectUrl(objectPath);
  }

  let resp: Response | null = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      resp = await signedFetch("PUT", s3Path, "", extraHeaders, fileData);
      break;
    } catch {
      // Coupure réseau : on re-mesure l'horloge et on retente une fois.
      resp = null;
      await measureClockOffset(true).catch(() => undefined);
    }
  }

  if (!resp) {
    throw new Error(
      "La connexion avec le stockage a été interrompue pendant l'envoi. Vérifiez votre connexion et réessayez : la vidéo est envoyée par morceaux, une vidéo plus courte passe plus vite.",
    );
  }

  if (!resp.ok) {
    const errorBody = await resp.text().catch(() => "");
    throw describeStorageError(resp.status, errorBody);
  }

  return objectUrl(objectPath);
}

// Récupère le contenu brut d'un objet (pour conversion / déplacement)
export async function getFileBytes(key: string): Promise<ArrayBuffer> {
  const resp = await signedFetch("GET", `/${SEAWEEDFS_BUCKET}/${key}`, "");
  if (!resp.ok) {
    throw new Error(`Erreur de lecture: ${resp.status}`);
  }
  return await resp.arrayBuffer();
}

// Déplace un fichier vers un autre dossier (conserve le même nom de fichier)
export async function moveFile(oldKey: string, newFolder: string): Promise<string> {
  const bytes = await getFileBytes(oldKey);
  const filename = oldKey.split("/").pop() || "fichier";
  const objectPath = `${newFolder}/${filename}`;
  const s3Path = `/${SEAWEEDFS_BUCKET}/${objectPath}`;

  const resp = await signedFetch("PUT", s3Path, "", {
    "Content-Type": "application/octet-stream",
    "x-amz-acl": "public-read",
  }, bytes);

  if (!resp.ok) {
    throw new Error(`Erreur de déplacement: ${resp.status}`);
  }

  await deleteFile(oldKey);
  return `${SEAWEEDFS_ENDPOINT.replace(/\/$/, "")}/${SEAWEEDFS_BUCKET}/${objectPath}`;
}

export async function listFiles(prefix: string): Promise<{
  files: SeaweedFile[];
  folders: string[];
  totalSize: number;
  totalSizeFormatted: string;
}> {
  const queryParts: string[] = ["list-type=2"];
  if (prefix) queryParts.push(`prefix=${encodeURIComponent(prefix)}`);

  const resp = await signedFetch("GET", `/${SEAWEEDFS_BUCKET}`, queryParts.join("&"));

  if (resp.status === 404) {
    return { files: [], folders: [], totalSize: 0, totalSizeFormatted: "0 o" };
  }

  if (!resp.ok) {
    const body = await resp.text().catch(() => "");
    throw new Error(`Erreur listage: ${resp.status} - ${body.slice(0, 200)}`);
  }

  const xmlBody = await resp.text();
  const allEntries = parseXmlListResponse(xmlBody);

  // Un marqueur `.keep` matérialise un dossier : on réserve son dossier dans la
  // liste mais on ne l'affiche JAMAIS comme fichier.
  const folderSet = new Set<string>();
  allEntries.forEach((f) => { if (f.folder) folderSet.add(f.folder); });

  const files = allEntries.filter((f) => !f.placeholder);
  const folders = Array.from(folderSet).sort();
  const totalSize = files.reduce((sum, f) => sum + f.size, 0);

  return {
    files,
    folders,
    totalSize,
    totalSizeFormatted: formatFileSize(totalSize),
  };
}

export async function deleteFile(key: string): Promise<boolean> {
  const resp = await signedFetch("DELETE", `/${SEAWEEDFS_BUCKET}/${key}`, "");
  return resp.ok || resp.status === 204;
}

function parseXmlListResponse(xml: string): SeaweedFile[] {
  const entries: SeaweedFile[] = [];
  const contentsRegex = /<Contents>([\s\S]*?)<\/Contents>/g;
  let match;

  while ((match = contentsRegex.exec(xml)) !== null) {
    const block = match[1];
    const keyMatch = block.match(/<Key>([^<]+)<\/Key>/);
    const sizeMatch = block.match(/<Size>(\d+)<\/Size>/);
    const dateMatch = block.match(/<LastModified>([^<]+)<\/LastModified>/);

    if (!keyMatch) continue;
    const key = keyMatch[1];
    if (key.endsWith("/")) continue;

    const size = sizeMatch ? parseInt(sizeMatch[1], 10) : 0;
    const lastModified = dateMatch ? dateMatch[1] : "";
    const parts = key.split("/");
    const filename = parts[parts.length - 1] || key;
    const folder = parts.length > 1 ? parts.slice(0, -1).join("/") : "";
    const ext = filename.split(".").pop()?.toLowerCase() || "";

    let type: SeaweedFile["type"] = "other";
    if (["jpg","jpeg","png","gif","webp","svg","bmp","ico"].includes(ext)) type = "image";
    else if (["mp4","webm","mov","avi","mkv"].includes(ext)) type = "video";

    entries.push({
      key,
      url: `${SEAWEEDFS_ENDPOINT.replace(/\/$/, "")}/${SEAWEEDFS_BUCKET}/${key}`,
      size,
      sizeFormatted: formatFileSize(size),
      lastModified,
      folder,
      filename,
      extension: ext,
      type,
      placeholder: filename === FOLDER_MARKER,
    });
  }

  return entries;
}