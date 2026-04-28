const BASE = '/api/yarns';

export const fetchYarns = async (search = '') => {
  const res = await fetch(`${BASE}${search ? `?search=${encodeURIComponent(search)}` : ''}`);
  if (!res.ok) throw new Error('Failed to fetch yarns');
  return res.json();
};

export const fetchYarn = async (id) => {
  const res = await fetch(`${BASE}/${id}`);
  if (!res.ok) throw new Error('Failed to fetch yarn');
  return res.json();
};

export const createYarn = async (data) => {
  const res = await fetch(BASE, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  if (!res.ok) { const e = await res.json(); throw new Error(e.error || 'Failed to create yarn'); }
  return res.json();
};

export const updateYarn = async (id, data) => {
  const res = await fetch(`${BASE}/${id}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
  if (!res.ok) { const e = await res.json(); throw new Error(e.error || 'Failed to update yarn'); }
  return res.json();
};

export const deleteYarn = async (id) => {
  const res = await fetch(`${BASE}/${id}`, { method: 'DELETE' });
  if (!res.ok) { const e = await res.json(); throw new Error(e.error || 'Failed to delete yarn'); }
  return res.json();
};

export const bulkDeleteYarns = async (ids) => {
  const res = await fetch(`${BASE}/bulk-delete`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids }) });
  if (!res.ok) { const e = await res.json(); throw new Error(e.error || 'Failed to delete yarns'); }
  return res.json();
};
