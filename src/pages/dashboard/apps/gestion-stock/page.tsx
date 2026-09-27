import { useState, useEffect, useCallback, useMemo } from 'react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/hooks/useAuth';
import { getCommerceId } from '@/lib/ownership';

// ============================================================
// Gestion Stock Avancée — pilotage du stock des produits.
// Lecture de `product_items`, ajustements persistés + historique
// dans `mouvementstock` (isolé par commerce).
// ============================================================

interface StockProduct {
  id: number;
  name: string;
  stock: number;
  price: number;
  cost_price: number | null;
  currency: string;
  status: string;
}

type Filter = 'all' | 'out' | 'low';

export default function StockAdvancedPage() {
  const { user } = useAuth();
  const [products, setProducts] = useState<StockProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [adjusting, setAdjusting] = useState<number | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const fetchProducts = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError(null);
    try {
      const { data, error: err } = await supabase
        .from('product_items')
        .select('id, name, stock, price, cost_price, currency, status')
        .eq('idcommerce', getCommerceId(user))
        .order('stock', { ascending: true });
      if (err) throw err;
      setProducts((data || []) as StockProduct[]);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Erreur de chargement');
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => { fetchProducts(); }, [fetchProducts]);

  const adjustStock = async (product: StockProduct, delta: number) => {
    if (!user) return;
    const newStock = Math.max(0, product.stock + delta);
    if (newStock === product.stock) return;
    setAdjusting(product.id);
    try {
      const { error: upErr } = await supabase
        .from('product_items')
        .update({ stock: newStock, updated_at: new Date().toISOString() })
        .eq('id', product.id);
      if (upErr) throw upErr;

      await supabase.from('mouvementstock').insert({
        idcommerce: getCommerceId(user),
        idarticle: product.id,
        quantiteactuelle: product.stock,
        quantiteajouter: delta,
        stocktotal: newStock,
        date: new Date().toISOString(),
      });

      setProducts((prev) => prev.map((p) => (p.id === product.id ? { ...p, stock: newStock } : p)));
    } catch (e: unknown) {
      setToast(e instanceof Error ? e.message : 'Erreur lors de l’ajustement');
    } finally {
      setAdjusting(null);
    }
  };

  const stats = useMemo(() => {
    const out = products.filter((p) => (p.stock ?? 0) <= 0).length;
    const low = products.filter((p) => (p.stock ?? 0) > 0 && (p.stock ?? 0) < 10).length;
    const value = products.reduce((s, p) => s + (p.stock || 0) * (p.cost_price || p.price || 0), 0);
    return { total: products.length, out, low, value };
  }, [products]);

  const filtered = products.filter((p) => {
    if (filter === 'out' && (p.stock ?? 0) > 0) return false;
    if (filter === 'low' && !((p.stock ?? 0) > 0 && (p.stock ?? 0) < 10)) return false;
    if (search && !p.name.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  const stockBadge = (stock: number) => {
    if (stock <= 0) return <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-red-50 text-red-600">Rupture</span>;
    if (stock < 10) return <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-600">Stock faible</span>;
    return <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-accent-50 text-accent-700">En stock</span>;
  };

  return (
    <div className="p-4 md:p-6">
      <div className="mb-6">
        <h2 className="text-xl md:text-2xl font-bold font-heading text-foreground-950"><i className="ri-archive-line mr-2 text-secondary-600"></i>Gestion Stock Avancée</h2>
        <p className="text-sm text-foreground-500 mt-1">Suivez et ajustez le stock de vos produits en temps réel</p>
      </div>

      {toast && (
        <div className="mb-4 px-4 py-3 rounded-lg text-sm bg-red-50 text-red-600 flex items-center justify-between">
          <span>{toast}</span><button onClick={() => setToast(null)} className="cursor-pointer"><i className="ri-close-line"></i></button>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4 mb-6">
        {[
          { label: 'Produits suivis', value: stats.total, icon: 'ri-box-3-line', color: 'text-primary-600' },
          { label: 'Ruptures', value: stats.out, icon: 'ri-error-warning-line', color: 'text-red-500' },
          { label: 'Stock faible', value: stats.low, icon: 'ri-alert-line', color: 'text-amber-500' },
          { label: 'Valeur du stock', value: Math.round(stats.value).toLocaleString(), icon: 'ri-money-cny-circle-line', color: 'text-accent-600' },
        ].map((s) => (
          <div key={s.label} className="bg-background-50 border border-background-200/70 rounded-lg p-4">
            <i className={`${s.icon} text-lg ${s.color}`}></i>
            <div className="text-2xl font-bold font-heading text-foreground-950 mt-2">{s.value}</div>
            <div className="text-xs text-foreground-500 mt-0.5">{s.label}</div>
          </div>
        ))}
      </div>

      <div className="flex flex-col sm:flex-row flex-wrap gap-3 mb-4">
        <div className="relative flex-1 max-w-md">
          <i className="ri-search-line absolute left-3 top-1/2 -translate-y-1/2 text-foreground-400 text-sm"></i>
          <input type="text" placeholder="Rechercher un produit..." value={search} onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 bg-background-50 border border-background-200/70 rounded-lg text-sm text-foreground-900 placeholder:text-foreground-400 focus:outline-none focus:border-primary-300" />
        </div>
        <div className="flex gap-2">
          {([['all', 'Tous'], ['low', 'Stock faible'], ['out', 'Ruptures']] as [Filter, string][]).map(([val, label]) => (
            <button key={val} onClick={() => setFilter(val)}
              className={`px-4 py-2.5 rounded-full text-sm font-medium whitespace-nowrap cursor-pointer transition-colors ${filter === val ? 'bg-primary-50 text-primary-700' : 'bg-background-50 border border-background-200/70 text-foreground-600 hover:bg-background-100'}`}>
              {label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20"><i className="ri-loader-4-line animate-spin text-2xl text-primary-500"></i></div>
      ) : error ? (
        <div className="flex flex-col items-center py-16"><p className="text-sm text-red-500 mb-3">{error}</p><button onClick={fetchProducts} className="px-4 py-2 bg-primary-500 text-background-50 rounded-full text-sm cursor-pointer">Réessayer</button></div>
      ) : filtered.length === 0 ? (
        <div className="text-center py-16 bg-background-50 border border-background-200/70 rounded-lg"><i className="ri-archive-line text-4xl text-foreground-300 mb-3 block"></i><p className="text-sm text-foreground-500">Aucun produit à afficher</p></div>
      ) : (
        <div className="bg-background-50 border border-background-200/70 rounded-lg overflow-hidden">
          <div className="hidden sm:grid grid-cols-12 gap-4 px-5 py-3 bg-background-100 border-b border-background-200/70 text-xs font-semibold text-foreground-500 uppercase tracking-wider">
            <div className="col-span-5">Produit</div>
            <div className="col-span-2">Statut</div>
            <div className="col-span-3">Stock</div>
            <div className="col-span-2 text-right">Ajuster</div>
          </div>
          <div className="divide-y divide-background-200/70">
            {filtered.map((p) => (
              <div key={p.id} className="grid grid-cols-1 sm:grid-cols-12 gap-3 sm:gap-4 px-5 py-4 items-center hover:bg-background-50/50">
                <div className="sm:col-span-5 min-w-0">
                  <h4 className="text-sm font-semibold text-foreground-900 truncate">{p.name}</h4>
                  <p className="text-xs text-foreground-400">{p.price?.toLocaleString()} {p.currency || 'MAD'}</p>
                </div>
                <div className="sm:col-span-2">{stockBadge(p.stock ?? 0)}</div>
                <div className="sm:col-span-3 text-sm text-foreground-700 font-semibold">{p.stock ?? 0} unités</div>
                <div className="sm:col-span-2 flex items-center justify-end gap-1">
                  <button onClick={() => adjustStock(p, -1)} disabled={adjusting === p.id || (p.stock ?? 0) <= 0}
                    className="w-8 h-8 flex items-center justify-center rounded-full bg-background-100 text-foreground-600 hover:bg-background-200/70 disabled:opacity-40 cursor-pointer"><i className="ri-subtract-line"></i></button>
                  <button onClick={() => adjustStock(p, 1)} disabled={adjusting === p.id}
                    className="w-8 h-8 flex items-center justify-center rounded-full bg-primary-50 text-primary-600 hover:bg-primary-100 disabled:opacity-40 cursor-pointer"><i className="ri-add-line"></i></button>
                  <button onClick={() => adjustStock(p, 10)} disabled={adjusting === p.id}
                    className="px-2 h-8 flex items-center rounded-full bg-secondary-50 text-secondary-700 text-xs font-medium hover:bg-secondary-100 disabled:opacity-40 cursor-pointer whitespace-nowrap">+10</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}