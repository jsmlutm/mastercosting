const BASE = '/api/finishings';

export const fetchFinishings = async (search = '') => {
  const res = await fetch(`${BASE}${search ? `?search=${encodeURIComponent(search)}` : ''}`);
  if (!res.ok) throw new Error('Failed to fetch finishing processes');
  return res.json();
};

export const fetchFinishing = async (id) => {
  const res = await fetch(`${BASE}/${id}`);
  if (!res.ok) throw new Error('Failed to fetch finishing process');
  return res.json();
};

export const createFinishing = async (data) => {
  const res = await fetch(BASE, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  if (!res.ok) { const e = await res.json(); throw new Error(e.error || 'Failed to create finishing process'); }
  return res.json();
};

export const updateFinishing = async (id, data) => {
  const res = await fetch(`${BASE}/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  if (!res.ok) { const e = await res.json(); throw new Error(e.error || 'Failed to update finishing process'); }
  return res.json();
};

export const deleteFinishing = async (id) => {
  const res = await fetch(`${BASE}/${id}`, { method: 'DELETE' });
  if (!res.ok) { const e = await res.json(); throw new Error(e.error || 'Failed to delete finishing process'); }
  return res.json();
};

export const bulkDeleteFinishings = async (ids) => {
  const res = await fetch(`${BASE}/bulk-delete`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids }) });
  if (!res.ok) { const e = await res.json(); throw new Error(e.error || 'Failed to delete finishing processes'); }
  return res.json();
};
