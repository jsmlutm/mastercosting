const BASE = '/api/velvet-structures';

export const fetchVelvetStructures = async () => {
  const res = await fetch(BASE);
  if (!res.ok) throw new Error('Failed to fetch velvet structures');
  return res.json();
};

export const fetchVelvetStructure = async (id) => {
  const res = await fetch(`${BASE}/${id}`);
  if (!res.ok) throw new Error('Failed to fetch velvet structure');
  return res.json();
};

export const createVelvetStructure = async (data) => {
  const res = await fetch(BASE, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  if (!res.ok) { const e = await res.json(); throw new Error(e.error || 'Failed to create'); }
  return res.json();
};

export const updateVelvetStructure = async (id, data) => {
  const res = await fetch(`${BASE}/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  if (!res.ok) { const e = await res.json(); throw new Error(e.error || 'Failed to update'); }
  return res.json();
};

export const deleteVelvetStructure = async (id) => {
  const res = await fetch(`${BASE}/${id}`, { method: 'DELETE' });
  if (!res.ok) { const e = await res.json(); throw new Error(e.error || 'Failed to delete'); }
  return res.json();
};

export const createCostingFromVelvetStructure = async (id) => {
  const res = await fetch(`${BASE}/${id}/create-costing`, { method: 'POST' });
  if (!res.ok) { const e = await res.json(); throw new Error(e.error || 'Failed to create costing'); }
  return res.json();
};
