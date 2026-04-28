const BASE = '/api/fabric-types';

export const fetchFabricTypes = async () => {
  const res = await fetch(BASE);
  if (!res.ok) throw new Error('Failed to fetch fabric types');
  return res.json();
};

export const createFabricType = async (data) => {
  const res = await fetch(BASE, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  if (!res.ok) { const e = await res.json(); throw new Error(e.error || 'Failed to create'); }
  return res.json();
};

export const updateFabricType = async (id, data) => {
  const res = await fetch(`${BASE}/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  if (!res.ok) { const e = await res.json(); throw new Error(e.error || 'Failed to update'); }
  return res.json();
};

export const deleteFabricType = async (id) => {
  const res = await fetch(`${BASE}/${id}`, { method: 'DELETE' });
  if (!res.ok) { const e = await res.json(); throw new Error(e.error || 'Failed to delete'); }
  return res.json();
};
