import type { ReactNode } from 'react';

// ─────────────────────────────────────────────────────────────
// ZIFEK — Affichage de l'organigramme
// Composant partagé entre l'espace association et le site public.
// L'arbre est construit à partir de `parent_id` (assoc_organs) : les organes
// sans parent sont affichés en tête, leurs subordonnés se raccrochent dessous.
// ─────────────────────────────────────────────────────────────

export interface OrganNode {
  id: number;
  name: string | null;
  kind: string | null;
  president: string | null;
  mandate_start: string | null;
  mandate_end: string | null;
  description: string | null;
  parent_id: number | null;
}

const KIND_META: Record<string, { label: string; icon: string; className: string }> = {
  assemblee: { label: 'Assemblée', icon: 'ri-group-line', className: 'bg-primary-100 text-primary-800' },
  bureau: { label: 'Bureau', icon: 'ri-government-line', className: 'bg-accent-100 text-accent-900' },
  conseil: { label: 'Conseil', icon: 'ri-scales-3-line', className: 'bg-secondary-100 text-secondary-900' },
  commission: { label: 'Commission', icon: 'ri-team-line', className: 'bg-background-200/70 text-foreground-700' },
};

function kindMeta(kind: string | null) {
  return KIND_META[(kind || '').toLowerCase()] || {
    label: 'Organe',
    icon: 'ri-organization-chart',
    className: 'bg-background-200/70 text-foreground-700',
  };
}

interface NodeCardProps {
  organ: OrganNode;
  children?: ReactNode;
  actions?: ReactNode;
}

function NodeCard({ organ, children, actions }: NodeCardProps) {
  const meta = kindMeta(organ.kind);
  return (
    <li className="relative">
      <div className="bg-background-50 border border-background-200/70 rounded-lg p-4 md:p-5">
        <div className="flex items-start gap-3">
          <span className={`w-9 h-9 rounded-lg flex items-center justify-center flex-shrink-0 ${meta.className}`}>
            <i className={meta.icon}></i>
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm md:text-base font-bold font-heading text-foreground-950 leading-snug">
                {organ.name || 'Organe'}
              </h3>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${meta.className}`}>
                {meta.label}
              </span>
            </div>
            {organ.president && (
              <p className="text-xs text-foreground-600 mt-1 flex items-center gap-1">
                <i className="ri-user-star-line text-foreground-400"></i>
                {organ.president}
              </p>
            )}
            {(organ.mandate_start || organ.mandate_end) && (
              <p className="text-[11px] text-foreground-400 mt-0.5 flex items-center gap-1">
                <i className="ri-calendar-line"></i>
                {[organ.mandate_start, organ.mandate_end].filter(Boolean).join(' → ')}
              </p>
            )}
            {organ.description && (
              <p className="text-xs text-foreground-500 mt-1.5 leading-relaxed line-clamp-3">{organ.description}</p>
            )}
          </div>
          {actions && <div className="flex items-center gap-1 flex-shrink-0">{actions}</div>}
        </div>
      </div>
      {children}
    </li>
  );
}

/** Construit et affiche l'organigramme complet. */
export default function OrgChart({
  organs,
  renderActions,
}: {
  organs: OrganNode[];
  /** Boutons optionnels (modifier / supprimer) affichés sur chaque carte. */
  renderActions?: (organ: OrganNode) => ReactNode;
}) {
  const byParent = new Map<number, OrganNode[]>();
  const ids = new Set(organs.map((o) => o.id));
  organs.forEach((o) => {
    const parent = o.parent_id && ids.has(o.parent_id) ? o.parent_id : 0;
    const list = byParent.get(parent) || [];
    list.push(o);
    byParent.set(parent, list);
  });

  const renderList = (parentId: number, depth: number, visited: Set<number>): ReactNode => {
    const list = byParent.get(parentId) || [];
    if (list.length === 0) return null;
    return (
      <ul className={`${depth === 0 ? 'space-y-4' : 'mt-3 ml-4 md:ml-6 pl-4 border-l-2 border-background-200/70 space-y-3'}`}>
        {list.map((organ) => {
          if (visited.has(organ.id)) return null;
          const next = new Set(visited);
          next.add(organ.id);
          return (
            <NodeCard key={organ.id} organ={organ} actions={renderActions ? renderActions(organ) : undefined}>
              {renderList(organ.id, depth + 1, next)}
            </NodeCard>
          );
        })}
      </ul>
    );
  };

  if (organs.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-12 bg-background-50 border border-background-200/70 rounded-lg">
        <span className="w-14 h-14 rounded-full bg-background-100 flex items-center justify-center mb-3">
          <i className="ri-organization-chart text-xl text-foreground-400"></i>
        </span>
        <p className="text-sm font-medium text-foreground-700">Organigramme non disponible</p>
        <p className="text-xs text-foreground-400 mt-1 text-center max-w-sm px-4">
          Les organes de l&apos;association n&apos;ont pas encore été renseignés.
        </p>
      </div>
    );
  }

  return <div>{renderList(0, 0, new Set())}</div>;
}