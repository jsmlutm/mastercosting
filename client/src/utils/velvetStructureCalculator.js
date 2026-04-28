export { getFibreType, FIBRE_COLOURS, FIBRE_BAR_COLOURS } from './fabricStructureCalculator.js';
import { getFibreType } from './fabricStructureCalculator.js';

/**
 * calculateVelvetStructure
 *
 * inputs = {
 *   fabricWidthCms,        // auto-calculated (ground warp ends / epi * 2.54)
 *   warpWastagePct,        // default 12
 *   wovenPpc,              // woven picks per cm
 *   weftWastageCms,        // default 19
 *   actualHeightCms,       // user-entered
 *   picks,                 // total weft picks in design repeat
 *   pileYarnWastageGms,    // default 0
 *   phyWt,                 // user-entered physical weight
 *   warpYarns: [{ yarn_type, quality, denier, total_ends, fabric_weight_gms }],
 *   weftYarns: [{ quality, denier, total_picks }],
 * }
 */
export function calculateVelvetStructure(inputs) {
  const {
    fabricWidthCms = 0,
    warpWastagePct = 12,
    wovenPpc = 0,
    weftWastageCms = 19,
    actualHeightCms = 0,
    picks = 0,
    pileYarnWastageGms = 0,
    phyWt = 0,
    warpYarns = [],
    weftYarns = [],
  } = inputs;

  // C. Design Repeat calculations
  const safeWovenPpc = wovenPpc || 0;
  // calculated_height_cms = (picks × 4) / woven_ppc
  const calculatedHeightCms = (safeWovenPpc > 0 && picks > 0)
    ? (picks * 4) / safeWovenPpc
    : 0;

  // crimp_pct = ((calculated_height - actual_height) / calculated_height) × 100
  const crimpPct = (calculatedHeightCms > 0 && actualHeightCms > 0)
    ? ((calculatedHeightCms - actualHeightCms) / calculatedHeightCms) * 100
    : 0;

  // final_ppc = total weft picks / actual_height_cms
  const totalWeftPicks = weftYarns.reduce((s, y) => s + (parseInt(y.total_picks) || 0), 0);
  const finalPpc = (totalWeftPicks > 0 && actualHeightCms > 0)
    ? totalWeftPicks / actualHeightCms
    : 0;

  // avg_ppc = average ppc_per_col across all weft yarns
  const weftYarnResults = weftYarns.map(yarn => {
    const totalPicks = parseInt(yarn.total_picks) || 0;
    const ppcPerCol = actualHeightCms > 0 ? totalPicks / actualHeightCms : 0;
    const fabricWeightGms = (yarn.denier * ppcPerCol * fabricWidthCms) / 9000;
    const costingWeightGms = fabricWeightGms + (yarn.denier * ppcPerCol * weftWastageCms) / 9000;
    return { ...yarn, ppcPerCol, fabricWeightGms, costingWeightGms };
  });

  const ppcValues = weftYarnResults.map(y => y.ppcPerCol).filter(v => v > 0);
  const avgPpc = ppcValues.length > 0
    ? ppcValues.reduce((s, v) => s + v, 0) / ppcValues.length
    : 0;

  // D. Warp yarn calculations
  // fabric_weight_gms is USER ENTERED for both ground and pile
  // costing_weight_gms per row:
  //   ground: fabric_weight_gms * (1 + warp_wastage_pct/100)
  //   pile:   fabric_weight_gms  (pile wastage added ONCE at total level, not per row)
  const warpYarnResults = warpYarns.map(yarn => {
    const fabricWeightGms = parseFloat(yarn.fabric_weight_gms) || 0;
    let costingWeightGms;
    if (yarn.yarn_type === 'pile') {
      costingWeightGms = fabricWeightGms; // pile wastage added once at total
    } else {
      // ground (default)
      costingWeightGms = fabricWeightGms * (1 + (warpWastagePct || 0) / 100);
    }
    return { ...yarn, fabricWeightGms, costingWeightGms };
  });

  const hasPileYarns = warpYarns.some(y => y.yarn_type === 'pile');
  const totalWarpFabricWeight = warpYarnResults.reduce((s, y) => s + (y.fabricWeightGms || 0), 0);
  // Pile wastage (pileYarnWastageGms) is added once to the total, not per row
  const totalWarpCostingWeight =
    warpYarnResults.reduce((s, y) => s + (y.costingWeightGms || 0), 0) +
    (hasPileYarns ? (pileYarnWastageGms || 0) : 0);

  const totalWeftFabricWeight = weftYarnResults.reduce((s, y) => s + (y.fabricWeightGms || 0), 0);
  const totalWeftCostingWeight = weftYarnResults.reduce((s, y) => s + (y.costingWeightGms || 0), 0);

  // F. Physical Weight
  // fabricWtPerMtr = phyWt (user entered); falls back to calculated total
  const fabricWtPerMtr = phyWt || 0;
  const costingWtPerMtr = totalWarpCostingWeight + totalWeftCostingWeight;

  // Composition: sum fabric weights by fibre type
  // Use getFibreType(quality) since there's no yarn master link
  const buildComposition = (yarns) => {
    const map = {};
    let total = 0;
    yarns.forEach(yarn => {
      const weight = yarn.fabricWeightGms || 0;
      if (weight === 0) return;
      const fibre = getFibreType(yarn.quality);
      map[fibre] = (map[fibre] || 0) + weight;
      total += weight;
    });
    if (total === 0) return [];
    return Object.entries(map)
      .map(([fibre, weight]) => ({ fibre, weight, pct: Math.round((weight / total) * 100) }))
      .sort((a, b) => b.pct - a.pct);
  };

  const groundWarpResults = warpYarnResults.filter(y => y.yarn_type !== 'pile');
  const pileWarpResults = warpYarnResults.filter(y => y.yarn_type === 'pile');

  const totalFabricForComposition = totalWarpFabricWeight + totalWeftFabricWeight;
  let compositionApproximate = false;
  if (warpYarnResults.some(y => y.fabricWeightGms > 0) || weftYarnResults.some(y => y.fabricWeightGms > 0)) {
    compositionApproximate = true;
  }

  const composition = buildComposition([...warpYarnResults, ...weftYarnResults]);
  const groundComposition = buildComposition([...groundWarpResults, ...weftYarnResults]);
  const pileComposition = buildComposition(pileWarpResults);


  return {
    calculatedHeightCms,
    crimpPct,
    finalPpc,
    avgPpc,
    warpYarnResults,
    weftYarnResults,
    totalWarpFabricWeight,
    totalWarpCostingWeight,
    totalWeftFabricWeight,
    totalWeftCostingWeight,
    fabricWtPerMtr,
    costingWtPerMtr,
    composition,
    groundComposition,
    pileComposition,
    compositionApproximate,
  };
}
