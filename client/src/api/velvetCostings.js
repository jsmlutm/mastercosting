const BASE = '/api/velvet-costings';

export const fetchVelvetCostings = async (versions = 'latest') => {
  const res = await fetch(versions === 'all' ? `${BASE}?versions=all` : BASE);
  if (!res.ok) throw new Error('Failed to fetch velvet costings');
  return res.json();
};

export const fetchVelvetCosting = async (id) => {
  const res = await fetch(`${BASE}/${id}`);
  if (!res.ok) throw new Error('Failed to fetch velvet costing');
  return res.json();
};

export const createVelvetCosting = async (data) => {
  const res = await fetch(BASE, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  if (!res.ok) { const e = await res.json(); throw new Error(e.error || 'Failed to create velvet costing'); }
  return res.json();
};

export const updateVelvetCosting = async (id, data) => {
  const res = await fetch(`${BASE}/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  if (!res.ok) { const e = await res.json(); throw new Error(e.error || 'Failed to update velvet costing'); }
  return res.json();
};

export const deleteVelvetCosting = async (id) => {
  const res = await fetch(`${BASE}/${id}`, { method: 'DELETE' });
  if (!res.ok) { const e = await res.json(); throw new Error(e.error || 'Failed to delete velvet costing'); }
  return res.json();
};

export const duplicateVelvetCosting = async (id) => {
  const res = await fetch(`${BASE}/${id}/duplicate`, { method: 'POST' });
  if (!res.ok) { const e = await res.json(); throw new Error(e.error || 'Failed to duplicate'); }
  return res.json();
};

export const fetchVelvetCostingVersions = async (id) => {
  const res = await fetch(`${BASE}/${id}/versions`);
  if (!res.ok) throw new Error('Failed to fetch version history');
  return res.json();
};

export const updateVelvetCostingPrices = async (id) => {
  const res = await fetch(`${BASE}/${id}/update-prices`, { method: 'POST' });
  if (!res.ok) { const e = await res.json(); throw new Error(e.error || 'Failed to update prices'); }
  return res.json();
};

export const fetchVelvetStalePriceCostings = async () => {
  const res = await fetch(`${BASE}/stale-prices`);
  if (!res.ok) throw new Error('Failed to fetch stale price velvet costings');
  return res.json();
};

export const fetchVelvetCostingByStructureId = async (fabricStructureId) => {
  const res = await fetch(`${BASE}/by-structure/${fabricStructureId}`);
  if (!res.ok) throw new Error('Failed to fetch linked velvet costing');
  return res.json();
};
