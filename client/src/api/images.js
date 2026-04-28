const BASE = '/api/images';

export const fetchImagesForFabricStructure = async (id) => {
  const res = await fetch(`${BASE}/fabric-structure/${id}`);
  if (!res.ok) throw new Error('Failed to fetch images');
  return res.json();
};

export const fetchImagesForFabricCosting = async (id) => {
  const res = await fetch(`${BASE}/fabric-costing/${id}`);
  if (!res.ok) throw new Error('Failed to fetch images');
  return res.json();
};

export const fetchImagesForVelvetCosting = async (id) => {
  const res = await fetch(`${BASE}/velvet-costing/${id}`);
  if (!res.ok) throw new Error('Failed to fetch images');
  return res.json();
};

export const fetchImagesByTempKey = async (tempKey) => {
  const res = await fetch(`${BASE}/temp/${tempKey}`);
  if (!res.ok) throw new Error('Failed to fetch temp images');
  return res.json();
};

// uploadParams: { temp_key } OR { entity_type, entity_id }
export const uploadImage = async (uploadParams, file) => {
  const form = new FormData();
  Object.entries(uploadParams).forEach(([k, v]) => form.append(k, String(v)));
  form.append('image', file);
  const res = await fetch(`${BASE}/upload`, { method: 'POST', body: form });
  if (!res.ok) { const e = await res.json(); throw new Error(e.error || 'Upload failed'); }
  return res.json();
};

export const linkTempImages = async (tempKey, fabricStructureId) => {
  const res = await fetch(`${BASE}/link-temp`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ temp_key: tempKey, fabric_structure_id: fabricStructureId }),
  });
  if (!res.ok) throw new Error('Failed to link temp images');
  return res.json();
};

export const updateImageCaption = async (id, caption) => {
  const res = await fetch(`${BASE}/${id}/caption`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ caption }),
  });
  if (!res.ok) throw new Error('Failed to update caption');
  return res.json();
};

export const deleteImage = async (id) => {
  const res = await fetch(`${BASE}/${id}`, { method: 'DELETE' });
  if (!res.ok) throw new Error('Failed to delete image');
  return res.json();
};

export const getImageUrl = (filename) => `/api/images/file/${filename}`;
