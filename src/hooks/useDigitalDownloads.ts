import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/lib/supabase';

export interface DigitalDownload {
  productId: number;
  orderId: number;
  name: string;
  fileName: string | null;
  note: string | null;
  url: string | null;
  quantity: number;
  date: string | null;
}

interface HeaderRow {
  id: number;
  created_at: string | null;
}

interface ItemRow {
  order_id: number;
  product_id: string;
  product_name: string | null;
  quantity: number;
}

interface ProductRow {
  id: number;
  name: string;
  product_type: string | null;
  digital_file_url: string | null;
  digital_file_name: string | null;
  digital_delivery_note: string | null;
}

/**
 * Produits DIGITAUX achetés par un client connecté.
 * Les achats sont retrouvés via order_headers.customer_id.
 * Partagé entre l'aperçu du compte (compteur) et l'onglet « Mes téléchargements ».
 */
export function useDigitalDownloads(userId?: number | string | null) {
  const [downloads, setDownloads] = useState<DigitalDownload[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!userId) {
      setDownloads([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const { data: headers, error: headerError } = await supabase
        .from('order_headers')
        .select('id, created_at')
        .eq('customer_id', String(userId))
        .order('created_at', { ascending: false });
      if (headerError) throw headerError;

      const headerRows = (headers as HeaderRow[]) || [];
      if (headerRows.length === 0) {
        setDownloads([]);
        return;
      }

      const orderIds = headerRows.map((h) => h.id);
      const { data: items, error: itemError } = await supabase
        .from('order_items')
        .select('order_id, product_id, product_name, quantity')
        .in('order_id', orderIds);
      if (itemError) throw itemError;

      const itemRows = (items as ItemRow[]) || [];
      if (itemRows.length === 0) {
        setDownloads([]);
        return;
      }

      const productIds = Array.from(
        new Set(itemRows.map((i) => Number(i.product_id)).filter((n) => !Number.isNaN(n))),
      );
      if (productIds.length === 0) {
        setDownloads([]);
        return;
      }

      const { data: products, error: prodError } = await supabase
        .from('product_items')
        .select('id, name, product_type, digital_file_url, digital_file_name, digital_delivery_note')
        .in('id', productIds);
      if (prodError) throw prodError;

      const productMap = new Map<number, ProductRow>();
      ((products as ProductRow[]) || []).forEach((p) => productMap.set(Number(p.id), p));

      const dateByOrder = new Map<number, string | null>();
      headerRows.forEach((h) => dateByOrder.set(h.id, h.created_at));

      const seen = new Set<number>();
      const list: DigitalDownload[] = [];
      itemRows.forEach((it) => {
        const pid = Number(it.product_id);
        const product = productMap.get(pid);
        if (!product) return;
        if ((product.product_type || 'physical') !== 'digital') return;
        if (seen.has(pid)) return;
        seen.add(pid);
        list.push({
          productId: pid,
          orderId: Number(it.order_id),
          name: product.name || it.product_name || `Produit #${pid}`,
          fileName: product.digital_file_name || null,
          note: product.digital_delivery_note || null,
          url: product.digital_file_url || null,
          quantity: Number(it.quantity) || 1,
          date: dateByOrder.get(Number(it.order_id)) ?? null,
        });
      });

      setDownloads(list);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Impossible de charger vos téléchargements.');
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    reload();
  }, [reload]);

  return { downloads, loading, error, reload };
}

export default useDigitalDownloads;