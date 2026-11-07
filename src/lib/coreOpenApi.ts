import { AGENT_TOOLS, type AgentToolDef, type JsonSchema } from '@/lib/coreAgentCatalog';

// ─────────────────────────────────────────────────────────────
// ZIFEK CORE — OPENAPI 3.1 (généré depuis le catalogue d'outils)
// La documentation n'est jamais écrite à la main : elle dérive du
// même catalogue que la passerelle et que le menu IA.
// Endpoint public visé : https://zifek.fr/api/v1/openapi.json
// ─────────────────────────────────────────────────────────────

export const OPENAPI_VERSION = '1.0.0';
export const API_BASE_URL = 'https://zifek.fr';

interface OpenApiOperation {
  operationId: string;
  summary: string;
  description: string;
  tags: string[];
  security: Record<string, string[]>[];
  parameters: { name: string; in: 'path' | 'query'; required: boolean; schema: JsonSchema; description: string }[];
  requestBody?: {
    required: boolean;
    content: { 'application/json': { schema: JsonSchema } };
  };
  responses: Record<string, { description: string; content: { 'application/json': { schema: JsonSchema } } }>;
  'x-zifek-permission': string;
  'x-zifek-risk': string;
  'x-zifek-requires-confirmation': boolean;
  'x-zifek-domain': string;
}

function pathParams(tool: AgentToolDef): string[] {
  const matches = tool.path.match(/\{([^}]+)\}/g) || [];
  return matches.map((m) => m.slice(1, -1));
}

function toOperation(tool: AgentToolDef): OpenApiOperation {
  const inPath = pathParams(tool);
  const props = tool.input.properties || {};
  const parameters = inPath.map((name) => ({
    name,
    in: 'path' as const,
    required: true,
    description: props[name]?.description || name,
    schema: { type: props[name]?.type || 'string', description: props[name]?.description },
  }));

  const bodyProps: Record<string, JsonSchema> = {};
  Object.entries(props).forEach(([k, v]) => {
    if (!inPath.includes(k)) bodyProps[k] = v;
  });
  const required = (tool.input.required || []).filter((k) => !inPath.includes(k));
  const hasBody = tool.httpMethod !== 'GET' && Object.keys(bodyProps).length > 0;

  return {
    operationId: tool.key,
    summary: tool.label,
    description: tool.description,
    tags: [tool.domain],
    security: [{ bearerAuth: [] }, { agentToken: [] }],
    parameters,
    ...(hasBody
      ? {
          requestBody: {
            required: required.length > 0,
            content: {
              'application/json': {
                schema: { type: 'object', properties: bodyProps, required },
              },
            },
          },
        }
      : {}),
    responses: {
      200: {
        description: 'Résultat normalisé du Core',
        content: {
          'application/json': {
            schema: {
              type: 'object',
              properties: {
                ok: { type: 'boolean', description: 'Appel accepté' },
                tool: { type: 'string', description: 'Outil exécuté' },
                count: { type: 'integer', description: 'Nombre de résultats' },
                data: { type: 'array', description: 'Résultats', items: { type: 'object' } },
                error: { type: 'string', description: 'Message d’erreur normalisé' },
              },
            },
          },
        },
      },
      401: {
        description: 'Identité absente ou jeton invalide',
        content: { 'application/json': { schema: { type: 'object' } } },
      },
      403: {
        description: 'Permission manquante pour cet outil',
        content: { 'application/json': { schema: { type: 'object' } } },
      },
      422: {
        description: 'Paramètres invalides',
        content: { 'application/json': { schema: { type: 'object' } } },
      },
      429: {
        description: 'Limite de débit atteinte',
        content: { 'application/json': { schema: { type: 'object' } } },
      },
    },
    'x-zifek-permission': tool.permission,
    'x-zifek-risk': tool.risk,
    'x-zifek-requires-confirmation': tool.requiresConfirmation,
    'x-zifek-domain': tool.domain,
  };
}

/** Document OpenAPI 3.1 complet. */
export function buildOpenApiDocument(baseUrl: string = API_BASE_URL) {
  const paths: Record<string, Record<string, OpenApiOperation>> = {};
  AGENT_TOOLS.forEach((tool) => {
    const key = tool.path.replace('/api/v1', '');
    if (!paths[key]) paths[key] = {};
    paths[key][tool.httpMethod.toLowerCase()] = toOperation(tool);
  });

  return {
    openapi: '3.1.0',
    info: {
      title: 'Zifek Core API',
      version: OPENAPI_VERSION,
      summary: 'API unifiée de Zifek Core pour les agents IA (Zifek AI, AnythingLLM, MCP).',
      description:
        "Toutes les opérations passent par la passerelle du Core : identité vérifiée côté serveur, " +
        "isolation tenant, contrôle de permission, validation, idempotence et journalisation. " +
        "L'agent IA ne transmet jamais d'identifiant utilisateur : celui-ci est résolu depuis le jeton.",
      contact: { name: 'Zifek', url: baseUrl },
      license: { name: 'Propriétaire Zifek' },
    },
    servers: [
      { url: `${baseUrl}/functions/v1/core-ai-gateway`, description: 'Passerelle IA Zifek Core' },
      { url: `${baseUrl}/api/v1`, description: 'API publique Zifek Core (v1)' },
    ],
    tags: [
      { name: 'search', description: 'Recherche et découverte' },
      { name: 'accommodation', description: 'Hébergements' },
      { name: 'restaurant', description: 'Restauration' },
      { name: 'guide', description: 'Guides et activités' },
      { name: 'service', description: 'Services et rendez-vous' },
      { name: 'product', description: 'Produits' },
      { name: 'cart', description: 'Panier' },
      { name: 'order', description: 'Commandes' },
      { name: 'event', description: 'Événements et billets' },
      { name: 'transport', description: 'Transport' },
      { name: 'booking', description: 'Couche de réservation unifiée' },
      { name: 'trip', description: 'Séjours et réservations multiples' },
      { name: 'backoffice', description: 'Espace professionnel' },
    ],
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          description: 'Jeton de session Zifek (utilisateur connecté).',
        },
        agentToken: {
          type: 'apiKey',
          in: 'header',
          name: 'x-zifek-agent-token',
          description:
            'Jeton d’agent à durée limitée, lié à un utilisateur et à une conversation. ' +
            'Émis depuis Zifek Core, jamais depuis le modèle IA.',
        },
      },
    },
    paths,
    'x-zifek-tool-count': AGENT_TOOLS.length,
  };
}

export function openApiJson(pretty = true): string {
  return JSON.stringify(buildOpenApiDocument(), null, pretty ? 2 : 0);
}

/** Télécharge le document OpenAPI (navigateur). */
export function downloadOpenApiSpec(): void {
  const blob = new Blob([openApiJson(true)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'zifek-core-openapi.json';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/** Extrait d'intégration AnythingLLM (Custom Agent Skills). */
export function anythingLlmIntegrationGuide(): string {
  return [
    '# Zifek Core × AnythingLLM',
    '',
    '## 1. Point d’entrée unique',
    'POST https://zifek.fr/functions/v1/core-ai-gateway',
    'Headers : Content-Type: application/json, x-zifek-agent-token: <jeton Zifek>',
    'Body   : { "tool": "<nom_outil>", "params": { ... } }',
    '',
    '## 2. Identité',
    'Le jeton d’agent est émis par Zifek Core pour UN utilisateur connecté.',
    'Il est stocké haché ; sa durée de vie est limitée et révocable à tout moment.',
    'Le modèle IA ne transmet JAMAIS de user_id : le Core le déduit du jeton.',
    '',
    '## 3. Catalogue',
    'GET https://zifek.fr/functions/v1/core-ai-gateway/tools',
    'GET https://zifek.fr/functions/v1/core-ai-gateway/openapi.json',
    '',
    '## 4. Boucle d’usage',
    '1. L’utilisateur écrit dans le chat Zifek AI.',
    '2. AnythingLLM choisit un outil du catalogue.',
    '3. La passerelle vérifie le jeton, la permission, les paramètres et les règles métier.',
    '4. Le module Zifek concerné exécute l’opération réelle.',
    '5. Le résultat normalisé revient dans le chat.',
    '',
    '## 5. Confirmations',
    'Les outils marqués requiresConfirmation=true (réservations, commandes, annulations)',
    'ne sont jamais exécutés sans confirmation explicite de l’utilisateur.',
  ].join('\n');
}