export function calculateCosting(costing, yarnLines, finishingLines, yarnsMap) {
  // Step 1: Yarn costs
  let totalYarnCost = 0;
  let totalDyeingCost = 0;
  for (const line of yarnLines) {
    const yarn = yarnsMap[line.yarn_id];
    if (!yarn) continue;
    const rmCost = (line.weight_to_issue_for_dyeing * yarn.cost_per_kg) / 1000;
    const dyeCost = (line.weight_to_issue_for_dyeing / 1000) * yarn.dyeing_cost;
    totalYarnCost += rmCost || 0;
    totalDyeingCost += dyeCost || 0;
  }

  // Step 2: Finishing cost
  let totalFinishingCost = 0;
  for (const line of finishingLines) {
    const cost = line.cost_override != null ? line.cost_override : (line.cost ?? line.base_cost ?? 0);
    totalFinishingCost += cost || 0;
  }

  // Freight: auto-calculated from fabric weight (same for Regular and Express)
  const freight = (costing.fabric_weight_per_meter || 0) * 450 / 1000;

  // Rejection: fixed at 3% of yarn + dyeing cost only (same for Regular and Express)
  const rejection = (totalYarnCost + totalDyeingCost) * 0.03;

  // Step 3: Regular costing
  const regularBase = totalYarnCost
    + totalDyeingCost
    + (costing.direct_conversion_cost || 0)
    + (costing.slow_production_surcharge_cost || 0)
    + totalFinishingCost;

  const totalCostCIF = Math.round(regularBase
    + freight
    + (costing.depreciation || 0)
    + (costing.interest_on_loan || 0)
    + rejection);

  const totalCostFOB = Math.round(totalCostCIF - freight);

  // Step 4: Express costing
  const expressBase = totalYarnCost
    + totalDyeingCost
    + (costing.express_direct_conversion_cost || 0)
    + (costing.express_slow_production_surcharge_cost || 0)
    + totalFinishingCost;

  const expressCostCIF = Math.round(expressBase
    + freight
    + (costing.express_depreciation || 0)
    + (costing.interest_on_loan || 0)
    + rejection);

  const expressCostFOB = Math.round(expressCostCIF - freight);

  // Step 5: Check cell
  const totalGmsPerMeter = yarnLines.reduce((sum, l) => sum + (parseFloat(l.gms_per_meter) || 0), 0);
  const checkCellOk = costing.costing_weight_per_meter
    ? Math.abs(totalGmsPerMeter - costing.costing_weight_per_meter) < 0.01
    : false;

  return {
    totalYarnCost,
    totalDyeingCost,
    totalFinishingCost,
    freight,
    rejection,
    totalCostCIF,
    totalCostFOB,
    expressCostCIF,
    expressCostFOB,
    totalGmsPerMeter,
    checkCellOk,
  };
}

export const formatINR = (amount) =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(amount || 0);

export const formatNum = (n, decimals = 2) =>
  (parseFloat(n) || 0).toFixed(decimals);
