const BASE = '/api/settings';

export const fetchSettings = () => fetch(BASE).then(r => r.json());
export const saveSettings = (data) =>
  fetch(BASE, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) })
    .then(r => r.json());
