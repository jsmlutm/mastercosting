const BASE = '/api/structures';

export const fetchStructures = async () => {
  const res = await fetch(BASE);
  if (!res.ok) throw new Error('Failed to fetch structures');
  return res.json();
};

export const fetchStructure = async (id) => {
  const res = await fetch(`${BASE}/${id}`);
  if (!res.ok) throw new Error('Failed to fetch structure');
  return res.json();
};

export const createStructure = async (data) => {
  const res = await fetch(BASE, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  if (!res.ok) { const e = await res.json(); throw new Error(e.error || 'Failed to create'); }
  return res.json();
};

export const updateStructure = async (id, data) => {
  const res = await fetch(`${BASE}/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  if (!res.ok) { const e = await res.json(); throw new Error(e.error || 'Failed to update'); }
  return res.json();
};

export const deleteStructure = async (id) => {
  const res = await fetch(`${BASE}/${id}`, { method: 'DELETE' });
  if (!res.ok) { const e = await res.json(); throw new Error(e.error || 'Failed to delete'); }
  return res.json();
};

export const createCostingFromStructure = async (id) => {
  const res = await fetch(`${BASE}/${id}/create-costing`, { method: 'POST' });
  if (!res.ok) { const e = await res.json(); throw new Error(e.error || 'Failed to create costing'); }
  return res.json();
};

export const fetchStructureCardData = async (id) => {
  const res = await fetch(`${BASE}/${id}/card-data`);
  if (!res.ok) throw new Error(`Failed to fetch card data for structure ${id}`);
  return res.json();
};
