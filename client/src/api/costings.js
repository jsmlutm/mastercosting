const BASE = '/api/costings';

export const fetchCostings = async (versions = 'latest') => {
  const res = await fetch(versions === 'all' ? `${BASE}?versions=all` : BASE);
  if (!res.ok) throw new Error('Failed to fetch costings');
  return res.json();
};

export const fetchCosting = async (id) => {
  const res = await fetch(`${BASE}/${id}`);
  if (!res.ok) throw new Error('Failed to fetch costing');
  return res.json();
};

export const createCosting = async (data) => {
  const res = await fetch(BASE, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  if (res.status === 409) {
    const e = await res.json();
    return { _duplicate: true, existingId: e.existingId, design_code: e.design_code };
  }
  if (!res.ok) { const e = await res.json(); throw new Error(e.error || 'Failed to create costing'); }
  return res.json();
};

export const updateCosting = async (id, data) => {
  const res = await fetch(`${BASE}/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  if (!res.ok) { const e = await res.json(); throw new Error(e.error || 'Failed to update costing'); }
  return res.json();
};

export const deleteCosting = async (id) => {
  const res = await fetch(`${BASE}/${id}`, { method: 'DELETE' });
  if (!res.ok) { const e = await res.json(); throw new Error(e.error || 'Failed to delete costing'); }
  return res.json();
};

export const duplicateCosting = async (id) => {
  const res = await fetch(`${BASE}/${id}/duplicate`, { method: 'POST' });
  if (!res.ok) { const e = await res.json(); throw new Error(e.error || 'Failed to duplicate costing'); }
  return res.json();
};

export const fetchCostingVersions = async (id) => {
  const res = await fetch(`${BASE}/${id}/versions`);
  if (!res.ok) throw new Error('Failed to fetch version history');
  return res.json();
};

export const updateCostingPrices = async (id) => {
  const res = await fetch(`${BASE}/${id}/update-prices`, { method: 'POST' });
  if (!res.ok) { const e = await res.json(); throw new Error(e.error || 'Failed to update prices'); }
  return res.json();
};


export const fetchStalePriceCostings = async () => {
  const res = await fetch(`${BASE}/stale-prices`);
  if (!res.ok) throw new Error('Failed to fetch stale price costings');
  return res.json();
};
