export function calculateVelvetCosting(costing, yarnLines, finishingLines = []) {
  let rawMaterialCost = 0;
  const yarnResults = yarnLines.map(line => {
    const costPerMtr = (line.weight_incl_dye ?? 0) * ((line.price_per_kg ?? 0) + (line.dyeing_cost ?? 0));
    rawMaterialCost += costPerMtr;
    return { ...line, costPerMtr };
  });

  const totalKoraWt = yarnLines.reduce((sum, l) => sum + (parseFloat(l.weight_kora) || 0), 0);
  const freightCalculated = totalKoraWt * 1.25 * 450;
  const ppc = parseFloat(costing.picks_per_cm) || 0;
  const ppcThreshold = parseFloat(costing.ppc_threshold) ?? 32;
  const picksPerCmCost = ppc > ppcThreshold ? (ppc - ppcThreshold) * 1.5 : 0;

  const totalFinishingCost = finishingLines.reduce((sum, l) => sum + (l.cost ?? 0), 0);

  const totalCostCIF =
    rawMaterialCost +
    (costing.direct_conversion_cost ?? 250) +
    picksPerCmCost +
    freightCalculated +
    (costing.interest_on_loan ?? 0) +
    (costing.depreciation ?? 300) +
    totalFinishingCost +
    (costing.twisting_charges ?? 0) +
    (costing.rejection_flat ?? 10) +
    (costing.designing ?? 0) +
    (costing.slow_production ?? 0);

  const totalCostFOB = totalCostCIF - freightCalculated;

  const totalInclDyeWt = yarnLines.reduce((sum, l) => sum + (l.weight_incl_dye ?? 0), 0);
  return { yarnResults, rawMaterialCost, freightCalculated, picksPerCmCost, totalFinishingCost, totalCostCIF, totalCostFOB, totalKoraWt, totalInclDyeWt };
}
