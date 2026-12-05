import CustomHomeBlocksRenderer from '@/components/feature/CustomHomeBlocks';

// ─────────────────────────────────────────────────────────────
// Balises de thème :
//   {{custom_blocks}}          → tous les blocs personnalisés activés
//   {{custom_block id="..."}}  → un seul bloc personnalisé précis
// Les identifiants sont visibles dans le dashboard → Blocs d'accueil.
// ─────────────────────────────────────────────────────────────

export default function CustomBlocksTag({ id }: { id?: string }) {
  const cleanId = (id || '').trim();
  if (cleanId) return <CustomHomeBlocksRenderer only={[cleanId]} />;
  return <CustomHomeBlocksRenderer />;
}