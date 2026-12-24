import { useEffect, useState } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useCart } from '@/hooks/useCart';
import { useTenant } from '@/hooks/useTenant';
import { useDisplayCurrency } from '@/hooks/useDisplayCurrency';
import { chargesVat, computeVat, VAT_RATE } from '@/lib/tax';
import { isDigitalProduct } from '@/lib/productType';
import { useStoreWhatsApp, buildWhatsAppUrl } from '@/hooks/useStoreWhatsApp';
import { resolveStoreName } from '@/lib/display';
import { useThemePageTracking } from '@/hooks/useThemePageTracking';
import {
  applySitePromo,
  clearSitePromo,
  readSitePromo,
  sitePromoDiscount,
  type SitePromo,
} from '@/lib/sitePromo';

export default function PanierPublic() {
  const navigate = useNavigate();
  const { items, count, subtotal, currency, removeFromCart, updateQuantity } = useCart();
  const { tenant, theme } = useTenant();
  // Suivi de visite du panier public (vues, IP, géo, provenance).
  useThemePageTracking('panier', tenant?.id ?? null, !!tenant);
  const { display, original } = useDisplayCurrency(currency);
  const whatsapp = useStoreWhatsApp();

  const vatEnabled = chargesVat(tenant?.tva);
  const vat = computeVat(subtotal, tenant?.tva);

  // Code de réduction / parrainage : vérifié dans le registre réel, jamais
  // décidé par le navigateur. Le total affiché est le total payé.
  const [promo, setPromo] = useState<SitePromo | null>(() => readSitePromo());
  const [promoInput, setPromoInput] = useState('');
  const [promoBusy, setPromoBusy] = useState(false);
  const [promoMessage, setPromoMessage] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);

  useEffect(() => {
    setPromo(readSitePromo());
  }, []);

  const discount = promo && promo.kind === 'discount' ? sitePromoDiscount(subtotal, promo.percent) : 0;
  const total = Math.max(0, subtotal + vat - discount);

  const handleApplyPromo = async () => {
    if (promoBusy) return;
    setPromoBusy(true);
    setPromoMessage(null);
    const result = await applySitePromo(promoInput, subtotal);
    if (!result.ok || !result.promo) {
      setPromoMessage({ type: 'error', text: result.error || 'Code refusé.' });
      setPromoBusy(false);
      return;
    }
    setPromo(result.promo);
    setPromoInput('');
    setPromoMessage({ type: 'ok', text: result.promo.message });
    setPromoBusy(false);
  };

  const handleRemovePromo = () => {
    clearSitePromo();
    setPromo(null);
    setPromoMessage(null);
  };

  // Message WhatsApp contenant TOUTE la commande (articles, quantités, total).
  const buildOrderMessage = (): string => {
    const storeName = resolveStoreName(tenant, theme);
    const lines = items.map(
      (item) => `• ${item.quantity} × ${item.product.name} — ${display(item.product.price * item.quantity, currency)}`,
    );
    return [
      `Bonjour ${storeName} ! Je souhaite passer commande :`,
      '',
      ...lines,
      '',
      `Total : ${display(total, currency)}`,
    ].join('\n');
  };

  return (
    <div className="min-h-screen bg-background-50">
      <section className="relative py-12 md:py-16 overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-b from-background-100/50 to-transparent"></div>
        <div className="relative w-full px-4 md:px-6 max-w-4xl mx-auto text-center">
          <h1 className="text-3xl md:text-4xl font-bold font-heading text-foreground-950 mb-2">
            Mon panier
          </h1>
          <p className="text-sm text-foreground-500">
            {count > 0 ? `${count} article${count > 1 ? 's' : ''} dans votre panier` : 'Votre panier est vide'}
          </p>
        </div>
      </section>

      <section className="pb-12 md:pb-16">
        <div className="w-full px-4 md:px-6 max-w-4xl mx-auto">
          {items.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 bg-background-50 border border-background-200/70 rounded-lg">
              <div className="w-16 h-16 rounded-full bg-background-100 flex items-center justify-center mb-4">
                <i className="ri-shopping-cart-line text-2xl text-foreground-400"></i>
              </div>
              <p className="text-foreground-600 font-medium mb-1">Votre panier est vide</p>
              <p className="text-sm text-foreground-500 mb-6">Parcourez nos produits pour trouver votre bonheur</p>
              <Link
                to="/products"
                className="px-6 py-2.5 bg-primary-500 text-background-50 rounded-full text-sm font-medium no-underline hover:bg-primary-600 transition-colors whitespace-nowrap"
              >
                Voir les produits
              </Link>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="bg-background-50 border border-background-200/70 rounded-lg overflow-hidden">
                <div className="divide-y divide-background-200/70">
                  {items.map((item) => (
                    <div key={item.product.id} className="flex items-center gap-4 p-4">
                      <div className="w-16 h-16 rounded-md bg-background-100 overflow-hidden flex-shrink-0">
                        {item.product.media ? (
                          <img
                            src={item.product.media}
                            alt={item.product.name}
                            className="w-full h-full object-cover"
                            onError={(e) => {
                              (e.target as HTMLImageElement).style.display = 'none';
                            }}
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center">
                            <i className="ri-shopping-bag-line text-xl text-foreground-300"></i>
                          </div>
                        )}
                      </div>

                      <div className="flex-1 min-w-0">
                        <h3 className="text-sm font-semibold text-foreground-900 truncate">
                          {item.product.name}
                        </h3>
                        <div className="flex items-center gap-2 mt-0.5">
                          <span className="text-sm font-bold text-primary-600 whitespace-nowrap">
                            {display(item.product.price, currency)}
                          </span>
                          {item.product.original_price != null && (
                            <span className="text-xs text-foreground-400 line-through whitespace-nowrap">
                              {display(item.product.original_price, currency)}
                            </span>
                          )}
                        </div>
                        {original(item.product.price, currency) && (
                          <span className="text-[11px] text-foreground-400">{original(item.product.price, currency)}</span>
                        )}
                      </div>

                      <div className="flex items-center gap-1 flex-shrink-0">
                        {isDigitalProduct(item.product) ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-secondary-700 bg-secondary-50 px-2 py-1 rounded-full whitespace-nowrap">
                            <i className="ri-download-cloud-2-line"></i>Digital
                          </span>
                        ) : (
                          <>
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.product.id, -1)}
                          className="w-7 h-7 rounded-full bg-background-100 border border-background-200/70 flex items-center justify-center text-foreground-500 hover:bg-background-200/70 hover:text-foreground-800 transition-colors cursor-pointer"
                          aria-label="Diminuer la quantité"
                        >
                          <i className="ri-subtract-line text-xs"></i>
                        </button>
                        <span className="w-8 text-center text-sm font-semibold text-foreground-900 tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          onClick={() => updateQuantity(item.product.id, 1)}
                          disabled={item.quantity >= item.product.stock}
                          className="w-7 h-7 rounded-full bg-background-100 border border-background-200/70 flex items-center justify-center text-foreground-500 hover:bg-background-200/70 hover:text-foreground-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                          aria-label="Augmenter la quantité"
                        >
                          <i className="ri-add-line text-xs"></i>
                        </button>
                          </>
                        )}
                      </div>

                      <span className="text-sm font-bold text-foreground-800 w-20 text-right tabular-nums flex-shrink-0 whitespace-nowrap">
                        {display(item.product.price * item.quantity, currency)}
                      </span>

                      <button
                        type="button"
                        onClick={() => removeFromCart(item.product.id)}
                        className="w-8 h-8 rounded-full flex items-center justify-center text-foreground-300 hover:text-red-500 hover:bg-red-50 transition-colors cursor-pointer flex-shrink-0"
                        aria-label="Retirer du panier"
                      >
                        <i className="ri-close-line"></i>
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-background-50 border border-background-200/70 rounded-lg p-5">
                <div className="rounded-lg border border-background-200/70 bg-background-100/60 p-3 mb-4">
                  <p className="text-xs font-semibold text-foreground-700 mb-2 flex items-center gap-1.5">
                    <i className="ri-coupon-3-line text-primary-600"></i>
                    Code de réduction ou de parrainage
                  </p>
                  {promo ? (
                    <div className="flex items-center justify-between gap-2 rounded-md bg-background-50 border border-background-200/70 px-3 py-2">
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-foreground-950 truncate">{promo.code}</p>
                        <p className="text-[11px] text-foreground-500">
                          {promo.kind === 'discount' ? `${promo.percent} % de remise` : 'Code de parrainage (sans remise)'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={handleRemovePromo}
                        className="text-xs text-foreground-500 hover:text-red-600 whitespace-nowrap cursor-pointer"
                      >
                        Retirer
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        name="promo_code"
                        value={promoInput}
                        onChange={(e) => setPromoInput(e.target.value.toUpperCase())}
                        placeholder="Ex. ZIF2026"
                        maxLength={40}
                        className="w-full box-border min-w-0 h-10 px-3 rounded-md border border-background-200/70 bg-background-50 text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300"
                      />
                      <button
                        type="button"
                        onClick={handleApplyPromo}
                        disabled={promoBusy || !promoInput.trim()}
                        className="h-10 px-4 rounded-md bg-secondary-500 text-background-50 text-xs font-semibold whitespace-nowrap cursor-pointer hover:bg-secondary-600 disabled:opacity-50 transition-colors flex items-center justify-center gap-1.5"
                      >
                        {promoBusy ? <i className="ri-loader-4-line animate-spin"></i> : <i className="ri-check-line"></i>}
                        Appliquer
                      </button>
                    </div>
                  )}
                  {promoMessage && (
                    <p className={`mt-2 text-[11px] rounded-md px-2.5 py-1.5 ${promoMessage.type === 'ok' ? 'bg-accent-100 text-accent-900' : 'bg-red-50 text-red-700'}`}>
                      {promoMessage.text}
                    </p>
                  )}
                </div>
                <div className="space-y-2 mb-4">
                  <div className="flex items-center justify-between">
                    <span className="text-foreground-500">Sous-total</span>
                    <span className="text-sm font-semibold text-foreground-900 tabular-nums">
                      {display(subtotal, currency)}
                    </span>
                  </div>
                  {vatEnabled && (
                    <div className="flex items-center justify-between">
                      <span className="text-foreground-500">TVA ({(VAT_RATE * 100).toFixed(0)}%)</span>
                      <span className="text-sm text-foreground-800 tabular-nums">
                        {display(vat, currency)}
                      </span>
                    </div>
                  )}
                  {discount > 0 && (
                    <div className="flex items-center justify-between">
                      <span className="text-foreground-500 flex items-center gap-1.5">
                        <i className="ri-coupon-3-line text-accent-600"></i>
                        Remise {promo ? promo.code : ''}
                      </span>
                      <span className="text-sm font-semibold text-accent-700 tabular-nums">
                        −{display(discount, currency)}
                      </span>
                    </div>
                  )}
                  <div className="flex items-center justify-between pt-2 border-t border-background-200/70">
                    <span className="text-foreground-950 font-bold">Total</span>
                    <span className="text-base font-bold text-primary-600 tabular-nums">
                      {display(total, currency)}
                    </span>
                  </div>
                  {original(total, currency) && (
                    <div className="flex items-center justify-between text-xs text-foreground-400">
                      <span>Montant réel</span>
                      <span>{original(total, currency)}</span>
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/checkout')}
                  className="w-full py-3 bg-primary-500 text-background-50 rounded-full text-sm font-bold hover:bg-primary-600 transition-colors cursor-pointer flex items-center justify-center gap-2 whitespace-nowrap"
                >
                  <i className="ri-arrow-right-line"></i>
                  Passer commande
                </button>
                {whatsapp.enabled && (
                  <a
                    href={buildWhatsAppUrl(whatsapp.number, buildOrderMessage())}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-3 w-full py-3 bg-secondary-500 text-background-50 rounded-full text-sm font-bold hover:bg-secondary-600 transition-colors cursor-pointer flex items-center justify-center gap-2 whitespace-nowrap no-underline"
                  >
                    <i className="ri-whatsapp-line text-base"></i>
                    Commander sur WhatsApp
                  </a>
                )}
                <p className="text-xs text-foreground-400 text-center mt-3">
                  {whatsapp.enabled
                    ? 'Envoyez votre commande complète sur WhatsApp, ou passez commande sur le site.'
                    : 'Paiement à la livraison ou à convenir — nous vous contacterons'}
                </p>
              </div>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}