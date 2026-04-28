/**
 * Migration: fixPileComposition.js
 *
 * Recalculates composition_json for all velvet structures stored in
 * fabric_structures using the updated getFibreType that recognises
 * TRAM / PTRAM / 20/22 / 40/44 / THROWN / ORGANZINE as Silk.
 *
 * Note: fabric_structures has no pile_composition_json / ground_composition_json
 * columns — those are computed on-the-fly in the print-card route using
 * serverFibreType(). The only stored field is composition_json (overall).
 * This migration refreshes that field so the React card-data endpoint also
 * reflects the corrected fibre classification.
 */

const { initPromise, getDb } = require('../db/database');

const getFibreType = (quality) => {
  if (!quality) return 'Other';
  const q = quality.toUpperCase();
  if (q.includes('TRAM'))      return 'Silk';
  if (q.includes('PTRAM'))     return 'Silk';
  if (q.includes('20/22'))     return 'Silk';
  if (q.includes('40/44'))     return 'Silk';
  if (q.includes('THROWN'))    return 'Silk';
  if (q.includes('ORGANZINE')) return 'Silk';
  if (q.includes('SILK'))      return 'Silk';
  if (q.includes('MULBERRY'))  return 'Silk';
  if (q.includes('VISCOSE'))   return 'Viscose';
  if (q.includes('RAYON'))     return 'Viscose';
  if (q.includes('BEMBERG'))   return 'Viscose';
  if (q.includes('CUPRO'))     return 'Viscose';
  if (q.includes('ECOVERA'))   return 'Viscose';
  if (q.includes('COTTON'))    return 'Cotton';
  if (q.includes('CTN'))       return 'Cotton';
  if (q.includes('LINEN'))     return 'Linen';
  if (q.includes(' LIN'))      return 'Linen';
  if (q.includes('WOOL'))      return 'Wool';
  if (q.includes('NYLON'))     return 'Nylon';
  if (q.includes('BAMBOO'))    return 'Bamboo';
  if (q.includes('CHENILLE'))  return 'Chenille';
  if (q.includes('FRASER'))    return 'Fraser';
  if (q.includes('ZARI'))      return 'Zari/Metallic';
  if (q.includes('LUREX'))     return 'Zari/Metallic';
  if (q.includes('METALLIC'))  return 'Zari/Metallic';
  if (q.includes('POLY'))      return 'Polyester';
  if (q.includes('PBT'))       return 'Polyester';
  if (q.includes('PTT'))       return 'Polyester';
  if (q.includes('RECYCLED'))  return 'Polyester';
  return 'Other';
};

const buildComposition = (yarns, totalWeight) => {
  const fibreMap = {};
  yarns.forEach(yarn => {
    const weight = parseFloat(yarn.fabric_weight_gms) || 0;
    if (!weight) return;
    const fibre = getFibreType(yarn.quality || yarn.yarn_name || '');
    fibreMap[fibre] = (fibreMap[fibre] || 0) + weight;
  });
  return Object.entries(fibreMap)
    .map(([fibre, weight]) => ({
      fibre,
      pct: totalWeight > 0 ? Math.round((weight / totalWeight) * 100) : 0,
    }))
    .sort((a, b) => b.pct - a.pct);
};

initPromise.then(() => {
  const db = getDb();

  const structures = db.prepare(`
    SELECT id, jsml_code FROM fabric_structures
    WHERE fabric_type = 'velvet'
    ORDER BY id
  `).all();

  console.log(`Processing ${structures.length} velvet structures in fabric_structures...\n`);

  let updated = 0;
  for (const structure of structures) {
    const warpYarns = db.prepare(`
      SELECT yarn_type, quality, fabric_weight_gms
      FROM fabric_structure_warp_yarns
      WHERE fabric_structure_id = ?
      ORDER BY sort_order
    `).all(structure.id);

    const weftYarns = db.prepare(`
      SELECT quality, fabric_weight_gms
      FROM fabric_structure_weft_yarns
      WHERE fabric_structure_id = ?
      ORDER BY sort_order
    `).all(structure.id);

    const allYarns = [...warpYarns, ...weftYarns];
    const totalWeight = allYarns.reduce((s, y) => s + (parseFloat(y.fabric_weight_gms) || 0), 0);
    const composition = buildComposition(allYarns, totalWeight);

    // Also compute ground/pile for logging (not stored — computed on-the-fly by print card)
    const groundYarns = [...warpYarns.filter(y => y.yarn_type !== 'pile'), ...weftYarns];
    const pileYarns   = warpYarns.filter(y => y.yarn_type === 'pile');
    const groundWeight = groundYarns.reduce((s, y) => s + (parseFloat(y.fabric_weight_gms) || 0), 0);
    const pileWeight   = pileYarns.reduce((s, y) => s + (parseFloat(y.fabric_weight_gms) || 0), 0);
    const groundComposition = buildComposition(groundYarns, groundWeight);
    const pileComposition   = buildComposition(pileYarns, pileWeight);

    db.prepare(`
      UPDATE fabric_structures SET composition_json = ? WHERE id = ?
    `).run(JSON.stringify(composition), structure.id);

    updated++;
    console.log(`✅ ${structure.jsml_code} (id=${structure.id}):`);
    console.log('   Overall:', composition.map(c => `${c.pct}% ${c.fibre}`).join(', '));
    console.log('   Ground: ', groundComposition.map(c => `${c.pct}% ${c.fibre}`).join(', ') || '(none)');
    console.log('   Pile:   ', pileComposition.map(c => `${c.pct}% ${c.fibre}`).join(', ') || '(none)');
    console.log();
  }

  console.log(`Migration complete. ${updated} structures updated.`);
  process.exit(0);
}).catch(err => {
  console.error('Migration failed:', err.message);
  process.exit(1);
});
