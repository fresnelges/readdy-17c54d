import type { ChatSearchResult } from '@/lib/chatResult';

interface PartnerSlotConfirmProps {
  result: ChatSearchResult;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  onOpenSite: () => void;
}

/** Date lisible en français (ex. « mardi 14 octobre 2026 »). */
function formatSlotDate(value?: string | null): string {
  if (!value) return '';
  try {
    return new Date(`${value}T00:00:00`).toLocaleDateString('fr-FR', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
  } catch {
    return value;
  }
}

/** Heure courte (ex. « 09:30 »). */
function formatSlotTime(value?: string | null): string {
  return (value || '').slice(0, 5);
}

/**
 * Réservation d'un créneau d'un SITE PARTENAIRE depuis le chat.
 * Rien n'est envoyé avant le clic sur « Confirmer la réservation » :
 * c'est une confirmation explicite, le créneau part chez le partenaire
 * et son commerçant est notifié.
 */
export default function PartnerSlotConfirm({
  result,
  busy,
  onConfirm,
  onCancel,
  onOpenSite,
}: PartnerSlotConfirmProps) {
  const partner = result.site_name || 'le partenaire';
  const label = result.resource_title || result.name;
  const date = formatSlotDate(result.slot_date);
  const time = formatSlotTime(result.slot_time);

  return (
    <div className="border-t border-accent-200/70 bg-accent-50/60 px-4 py-3 flex-shrink-0">
      <p className="text-sm font-bold text-foreground-900 flex items-center gap-2 mb-1">
        <i className="ri-calendar-check-line text-accent-600"></i>
        Confirmer la réservation
      </p>
      <p className="text-xs text-foreground-600 leading-relaxed mb-1">
        <span className="font-semibold text-foreground-800">{label}</span>
        {date ? ` — ${date}` : ''}
        {time ? ` à ${time}` : ''}
      </p>
      <p className="text-[11px] text-foreground-500 mb-3">
        <i className="ri-global-line mr-1"></i>
        Chez {partner}
        {typeof result.price === 'number' && result.price > 0
          ? ` · ${result.price.toLocaleString('fr-FR')} ${result.currency || ''}`
          : ''}
        {' · '}
        rien n&apos;est envoyé sans votre confirmation.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onCancel}
          disabled={busy}
          className="flex-1 min-w-[120px] py-2.5 rounded-full border border-background-200/70 text-foreground-600 text-sm font-medium whitespace-nowrap hover:bg-background-100 transition-colors cursor-pointer disabled:opacity-60"
        >
          Non, revenir
        </button>
        <button
          type="button"
          onClick={onOpenSite}
          disabled={busy}
          className="min-w-[120px] py-2.5 px-4 rounded-full border border-background-200/70 text-foreground-600 text-sm font-medium whitespace-nowrap hover:bg-background-100 transition-colors cursor-pointer disabled:opacity-60"
        >
          <i className="ri-external-link-line mr-1"></i>
          Voir le site
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={busy}
          className="flex-1 min-w-[160px] py-2.5 rounded-full bg-accent-500 text-background-50 dark:text-foreground-950 text-sm font-bold whitespace-nowrap hover:bg-accent-600 transition-colors cursor-pointer disabled:opacity-60 flex items-center justify-center gap-1.5"
        >
          {busy ? (
            <>
              <i className="ri-loader-4-line animate-spin"></i>
              Réservation...
            </>
          ) : (
            <>
              <i className="ri-check-line"></i>
              Confirmer la réservation
            </>
          )}
        </button>
      </div>
    </div>
  );
}