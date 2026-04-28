export function getFibreType(quality) {
  if (!quality) return 'Other';
  const q = quality.toUpperCase();
  if (q.includes('TRAM')) return 'Silk';
  if (q.includes('PTRAM')) return 'Silk';
  if (q.includes('20/22')) return 'Silk';
  if (q.includes('40/44')) return 'Silk';
  if (q.includes('THROWN')) return 'Silk';
  if (q.includes('ORGANZINE')) return 'Silk';
  if (q.includes('SILK')) return 'Silk';
  if (q.includes('MULBERRY')) return 'Silk';
  if (q.includes('VISCOSE')) return 'Viscose';
  if (q.includes('RAYON')) return 'Viscose';
  if (q.includes('BEMBERG')) return 'Viscose';
  if (q.includes('CUPRO')) return 'Viscose';
  if (q.includes('ECOVERA')) return 'Viscose';
  if (q.includes('COTTON')) return 'Cotton';
  if (q.includes('CTN')) return 'Cotton';
  if (q.includes('LINEN')) return 'Linen';
  if (q.includes(' LIN')) return 'Linen';
  if (q.includes('WOOL')) return 'Wool';
  if (q.includes('NYLON')) return 'Nylon';
  if (q.includes('BAMBOO')) return 'Bamboo';
  if (q.includes('CHENILLE')) return 'Chenille';
  if (q.includes('FRASER')) return 'Fraser';
  if (q.includes('ZARI')) return 'Zari/Metallic';
  if (q.includes('LUREX')) return 'Zari/Metallic';
  if (q.includes('METALLIC')) return 'Zari/Metallic';
  if (q.includes('POLY')) return 'Polyester';
  if (q.includes('PBT')) return 'Polyester';
  if (q.includes('PTT')) return 'Polyester';
  if (q.includes('RECYCLED')) return 'Polyester';
  return 'Other';
}

export const FIBRE_COLOURS = {
  Polyester: 'bg-blue-100 text-blue-800',
  'Recycled Polyester': 'bg-blue-200 text-blue-900',
  'FR Polyester': 'bg-indigo-100 text-indigo-800',
  'Spun Polyester': 'bg-sky-100 text-sky-800',
  Viscose: 'bg-purple-100 text-purple-800',
  'Filament Viscose': 'bg-purple-200 text-purple-900',
  'Ecovera Spun Viscose': 'bg-fuchsia-100 text-fuchsia-800',
  Cotton: 'bg-green-100 text-green-800',
  'BCI Cotton': 'bg-emerald-100 text-emerald-800',
  Silk: 'bg-amber-100 text-amber-800',
  Linen: 'bg-teal-100 text-teal-800',
  Wool: 'bg-red-100 text-red-800',
  Nylon: 'bg-cyan-100 text-cyan-800',
  Acrylic: 'bg-orange-100 text-orange-800',
  Bamboo: 'bg-lime-100 text-lime-800',
  Modal: 'bg-violet-100 text-violet-800',
  'Cupro/Bemberg': 'bg-pink-100 text-pink-800',
  'Zari/Metallic': 'bg-slate-100 text-slate-700',
  Zari: 'bg-yellow-100 text-yellow-800',
  Lurex: 'bg-yellow-200 text-yellow-900',
  Other: 'bg-gray-100 text-gray-700',
};

export const FIBRE_BAR_COLOURS = {
  Polyester: '#93c5fd',
  'Recycled Polyester': '#60a5fa',
  'FR Polyester': '#818cf8',
  'Spun Polyester': '#7dd3fc',
  Viscose: '#c4b5fd',
  'Filament Viscose': '#a78bfa',
  'Ecovera Spun Viscose': '#e879f9',
  Cotton: '#86efac',
  'BCI Cotton': '#34d399',
  Silk: '#fcd34d',
  Linen: '#5eead4',
  Wool: '#fca5a5',
  Nylon: '#67e8f9',
  Acrylic: '#fdba74',
  Bamboo: '#bef264',
  Modal: '#a78bfa',
  'Cupro/Bemberg': '#f9a8d4',
  'Zari/Metallic': '#cbd5e1',
  Zari: '#fde68a',
  Lurex: '#fbbf24',
  Other: '#d1d5db',
};

export function calculateFabricStructure(inputs) {
  const {
    fabricWidthCms,
    warpWastagePct,
    wovenPpc,
    weftWastageCms,
    actualHeightCms,
    sizeWidth,
    horizontalRepeatCms,
    warpYarns = [],
    weftYarns = [],
    fabricType = 'jacquard',
    picks = 0,
    phyWt = 0,
    pileYarnWastageGms = 0,
  } = inputs;

  const safeWovenPpc = wovenPpc || 0;

  const totalPics = weftYarns.reduce((s, y) => s + (y.totalPicks || 0), 0);
  const totalPicsForHeight = weftYarns.reduce((s, y) => s + (y.cramming ? 0 : (y.totalPicks || 0)), 0);
  const calculatedHeightCms = safeWovenPpc > 0 && totalPicsForHeight > 0
    ? totalPicsForHeight / safeWovenPpc
    : 0;

  const crimpPct = (actualHeightCms && calculatedHeightCms)
    ? fabricType === 'velvet'
      ? ((calculatedHeightCms - actualHeightCms) / actualHeightCms) * 100
      : ((calculatedHeightCms - actualHeightCms) / calculatedHeightCms) * 100
    : 0;

  const crimpFactor = (actualHeightCms > 0 && calculatedHeightCms > 0)
    ? calculatedHeightCms / actualHeightCms
    : 1;

  // Weft is computed first — velvet pile derivation depends on weft total
  const weftYarnResults = weftYarns.map(yarn => {
    const ppcPerCol = actualHeightCms > 0 ? yarn.totalPicks / actualHeightCms : 0;
    const fabricWeightGms = (yarn.denier * ppcPerCol * (fabricWidthCms || 0)) / 9000;
    const costingWeightGms = fabricWeightGms + (yarn.denier * ppcPerCol * (weftWastageCms || 0)) / 9000;
    return { ...yarn, ppcPerCol, fabricWeightGms, costingWeightGms };
  });

  const totalWeftFabricWeight = weftYarnResults.reduce((s, y) => s + (y.fabricWeightGms || 0), 0);
  const totalWeftCostingWeight = weftYarnResults.reduce((s, y) => s + (y.costingWeightGms || 0), 0);

  // Warp computation — velvet uses separate formulas per yarn type
  let warpYarnResults;
  if (fabricType === 'velvet') {
    const pileCount = Math.max(1, warpYarns.filter(y => y.yarnType === 'pile').length);
    const wastagePerPile = (pileYarnWastageGms || 0) / pileCount;

    // First pass: compute all ground warp weights
    const groundResults = warpYarns.map(yarn => {
      if (yarn.yarnType !== 'ground') return yarn;
      const fabricWeightGms = (yarn.totalEnds * yarn.denier * 1.08) / 9000;
      const costingWeightGms = fabricWeightGms * (1 + (warpWastagePct || 0) / 100);
      return { ...yarn, fabricWeightGms, costingWeightGms };
    });
    const totalGroundFabricWeight = groundResults
      .filter(y => y.yarnType === 'ground')
      .reduce((s, y) => s + (y.fabricWeightGms || 0), 0);

    // Second pass: compute pile weights
    warpYarnResults = groundResults.map(yarn => {
      if (yarn.yarnType === 'ground') return yarn;
      // pile: when single pile, auto-calculate from PHY WT; when multiple, user-entered
      const fabricWeightGms = pileCount === 1
        ? Math.max(0, (phyWt || 0) - totalGroundFabricWeight - totalWeftFabricWeight)
        : (yarn.fabricWeightGms || 0);
      const costingWeightGms = fabricWeightGms + wastagePerPile;
      return { ...yarn, fabricWeightGms, costingWeightGms };
    });
  } else {
    warpYarnResults = warpYarns.map(yarn => {
      const fabricWeightGms = (yarn.totalEnds * yarn.denier) / 9000 * crimpFactor;
      const costingWeightGms = fabricWeightGms * (1 + (warpWastagePct || 0) / 100);
      return { ...yarn, fabricWeightGms, costingWeightGms };
    });
  }

  const totalWarpFabricWeight = warpYarnResults.reduce((s, y) => s + (y.fabricWeightGms || 0), 0);
  const totalWarpCostingWeight = warpYarnResults.reduce((s, y) => s + (y.costingWeightGms || 0), 0);

  const finalPpc = (totalPics > 0 && actualHeightCms > 0) ? totalPics / actualHeightCms : 0;

  // For velvet: avg_ppc = woven_ppc * 1.5 (matches Section G display in StructureForm)
  // For jacquard: avg_ppc = final_ppc
  const avgPpc = fabricType === 'velvet'
    ? (safeWovenPpc > 0 ? safeWovenPpc * 1.5 : 0)
    : finalPpc;

  const totalAllEnds = warpYarnResults.reduce((s, y) => s + (y.totalEnds || 0), 0);
  const finishedWidthCms = (horizontalRepeatCms && sizeWidth)
    ? (horizontalRepeatCms * totalAllEnds) / sizeWidth
    : 0;

  const fabricWtPerMtr = totalWarpFabricWeight + totalWeftFabricWeight;
  const costingWtPerMtr = totalWarpCostingWeight + totalWeftCostingWeight;

  // Composition — use yarn master composition data if available, fall back to name-based guess
  const buildCompositionFromYarns = (yarns, totalWeight) => {
    const map = {};
    let approximate = false;
    yarns.forEach(yarn => {
      const weight = yarn.fabricWeightGms || 0;
      if (weight === 0) return;
      if (yarn.composition && yarn.composition.length > 0) {
        yarn.composition.forEach(c => {
          map[c.fibre_type] = (map[c.fibre_type] || 0) + weight * (c.percentage / 100);
        });
      } else {
        const fibre = getFibreType(yarn.quality);
        map[fibre] = (map[fibre] || 0) + weight;
        approximate = true;
      }
    });
    if (totalWeight <= 0) return { entries: [], approximate };
    return {
      entries: Object.entries(map).map(([fibre, weight]) => ({
        fibre,
        weight,
        pct: Math.round((weight / totalWeight) * 100),
      })).sort((a, b) => b.pct - a.pct),
      approximate,
    };
  };

  const groundWarpResults = warpYarnResults.filter(y => y.yarnType !== 'pile');
  const pileWarpResults   = warpYarnResults.filter(y => y.yarnType === 'pile');

  const overallResult = buildCompositionFromYarns([...warpYarnResults, ...weftYarnResults], fabricWtPerMtr);
  const composition = overallResult.entries;
  const compositionApproximate = overallResult.approximate;

  const groundTotal = groundWarpResults.reduce((s, y) => s + (y.fabricWeightGms || 0), 0)
    + weftYarnResults.reduce((s, y) => s + (y.fabricWeightGms || 0), 0);
  const pileTotal = pileWarpResults.reduce((s, y) => s + (y.fabricWeightGms || 0), 0);

  const groundComposition = buildCompositionFromYarns([...groundWarpResults, ...weftYarnResults], groundTotal).entries;
  const pileComposition   = buildCompositionFromYarns(pileWarpResults, pileTotal).entries;

  return {
    totalPics,
    calculatedHeightCms,
    crimpPct,
    finalPpc,
    avgPpc,
    finishedWidthCms,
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
