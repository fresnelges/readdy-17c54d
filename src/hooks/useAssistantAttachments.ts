import { useCallback, useEffect, useRef, useState } from 'react';
import { compressImageFile } from '@/lib/imageCompress';
import { uploadToSeaweedFS } from '@/lib/seaweedfs';

/**
 * useAssistantAttachments — photos jointes au chat de l'assistant marchand.
 *
 * Le commerçant prend la photo d'un article et demande « ajoute ce produit à
 * la boutique avec le prix 200 dhs ». Deux versions de chaque image sont
 * préparées :
 *  • `inline` : contenu compressé en base64, pour que l'IA voie TOUJOURS
 *    l'image (aucune dépendance à un lien accessible) ;
 *  • `urls`    : adresse publique hébergée, enregistrée avec la fiche.
 */

export interface AssistantAttachment {
  id: string;
  file: File;
  preview: string;
}

export const MAX_ASSISTANT_IMAGES = 3;

export interface PreparedAttachments {
  urls: string[];
  inline: string[];
}

function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Lecture de l’image impossible'));
    reader.readAsDataURL(file);
  });
}

export function useAssistantAttachments(userId?: number | null) {
  const [items, setItems] = useState<AssistantAttachment[]>([]);
  const [preparing, setPreparing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const previewsRef = useRef<string[]>([]);

  useEffect(() => {
    return () => {
      previewsRef.current.forEach((url) => URL.revokeObjectURL(url));
      previewsRef.current = [];
    };
  }, []);

  const addFiles = useCallback((files: FileList | File[] | null) => {
    const list = Array.from(files || []);
    if (list.length === 0) return;
    setError(null);
    setItems((prev) => {
      const remaining = MAX_ASSISTANT_IMAGES - prev.length;
      if (remaining <= 0) {
        setError(`Vous pouvez joindre jusqu’à ${MAX_ASSISTANT_IMAGES} photos.`);
        return prev;
      }
      const accepted: AssistantAttachment[] = [];
      for (const file of list.slice(0, remaining)) {
        if (!file.type.startsWith('image/')) {
          setError(`« ${file.name} » n’est pas une image.`);
          continue;
        }
        const preview = URL.createObjectURL(file);
        previewsRef.current.push(preview);
        accepted.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          file,
          preview,
        });
      }
      return [...prev, ...accepted];
    });
  }, []);

  const remove = useCallback((id: string) => {
    setItems((prev) => {
      const target = prev.find((i) => i.id === id);
      if (target) {
        URL.revokeObjectURL(target.preview);
        previewsRef.current = previewsRef.current.filter((p) => p !== target.preview);
      }
      return prev.filter((i) => i.id !== id);
    });
  }, []);

  const clear = useCallback(() => {
    setItems((prev) => {
      prev.forEach((item) => URL.revokeObjectURL(item.preview));
      return [];
    });
    previewsRef.current = [];
    setError(null);
  }, []);

  /** Compresse, prépare le base64 et héberge chaque photo. */
  const prepare = useCallback(async (): Promise<PreparedAttachments> => {
    if (items.length === 0) return { urls: [], inline: [] };
    setPreparing(true);
    setError(null);
    const urls: string[] = [];
    const inline: string[] = [];
    try {
      for (const item of items) {
        let compressed: File = item.file;
        try {
          compressed = await compressImageFile(item.file, {
            maxBytes: 220 * 1024,
            maxDimension: 900,
            mimeType: 'image/jpeg',
          });
        } catch {
          compressed = item.file;
        }
        try {
          inline.push(await fileToDataUrl(compressed));
        } catch { /* le lien prendra le relais */ }
        try {
          const buffer = await compressed.arrayBuffer();
          const uid = userId && userId > 0 ? userId : 'anonyme';
          const safeName = `photo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}.jpg`;
          const url = await uploadToSeaweedFS(
            new Uint8Array(buffer),
            safeName,
            'image/jpeg',
            `users/${uid}/assistant`,
          );
          if (url) urls.push(url);
        } catch { /* le base64 suffit pour l'analyse */ }
      }
      return { urls, inline };
    } finally {
      setPreparing(false);
    }
  }, [items, userId]);

  return { items, addFiles, remove, clear, prepare, preparing, error, setError };
}