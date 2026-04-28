import React, { useEffect, useState, useCallback } from 'react';
import toast from 'react-hot-toast';
import { fetchPersonnel, createPerson, updatePerson, deletePerson } from '../api/personnel.js';

const ROLES = [
  { key: 'artist', label: 'Artists' },
  { key: 'designer', label: 'Concept Designers' },
  { key: 'weave_technician', label: 'Weave Technicians' },
  { key: 'colourway', label: 'Colourways' },
];

function PersonnelSection({ role, label, people, onAdd, onEdit, onDelete }) {
  const [newName, setNewName] = useState('');
  const [editId, setEditId] = useState(null);
  const [editName, setEditName] = useState('');

  // Colourways section shows both colourway entries and concept designers (read-only)
  const isColourways = role === 'colourway';
  const ownList = people.filter(p => p.role === role);
  const conceptDesigners = isColourways ? people.filter(p => p.role === 'designer') : [];
  const list = ownList;

  const handleAdd = async (e) => {
    e.preventDefault();
    if (!newName.trim()) return;
    await onAdd({ name: newName.trim(), role });
    setNewName('');
  };

  const handleEdit = async (e) => {
    e.preventDefault();
    await onEdit(editId, { name: editName.trim(), role });
    setEditId(null);
  };

  return (
    <div className="card">
      <h4 className="font-semibold text-slate-700 mb-3">{label}</h4>
      <ul className="space-y-1 mb-4">
        {conceptDesigners.map(p => (
          <li key={`cd-${p.id}`} className="flex items-center gap-2">
            <span className="flex-1 text-sm text-slate-700">{p.name}</span>
            <span className="text-xs text-slate-400 bg-slate-100 px-2 py-0.5 rounded">Concept Designer</span>
          </li>
        ))}
        {list.length === 0 && conceptDesigners.length === 0 && (
          <li className="text-sm text-slate-400 italic">No {label.toLowerCase()} added yet.</li>
        )}
        {list.map(p => (
          <li key={p.id} className="flex items-center gap-2">
            {editId === p.id ? (
              <form onSubmit={handleEdit} className="flex gap-2 flex-1">
                <input
                  className="input flex-1 text-sm"
                  value={editName}
                  onChange={e => setEditName(e.target.value)}
                  autoFocus
                />
                <button type="submit" className="btn-primary text-xs px-3 py-1.5">Save</button>
                <button type="button" onClick={() => setEditId(null)} className="btn-secondary text-xs px-3 py-1.5">Cancel</button>
              </form>
            ) : (
              <>
                <span className="flex-1 text-sm text-slate-700">{p.name}</span>
                <button onClick={() => { setEditId(p.id); setEditName(p.name); }} className="text-xs text-teal-600 hover:text-teal-700 font-medium">Edit</button>
                <button onClick={() => onDelete(p.id)} className="text-xs text-red-400 hover:text-red-600 font-medium">Delete</button>
              </>
            )}
          </li>
        ))}
      </ul>
      <form onSubmit={handleAdd} className="flex gap-2">
        <input
          className="input flex-1 text-sm"
          placeholder={`Add ${label.slice(0, -1).toLowerCase()} name...`}
          value={newName}
          onChange={e => setNewName(e.target.value)}
        />
        <button type="submit" disabled={!newName.trim()} className="btn-primary text-sm disabled:opacity-40">+ Add</button>
      </form>
    </div>
  );
}

export default function PersonnelMaster() {
  const [people, setPeople] = useState([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try { setPeople(await fetchPersonnel()); }
    catch (e) { toast.error('Failed to load personnel'); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleAdd = async (data) => {
    try { await createPerson(data); toast.success('Added'); load(); }
    catch (e) { toast.error(e.message); }
  };

  const handleEdit = async (id, data) => {
    try { await updatePerson(id, data); toast.success('Updated'); load(); }
    catch (e) { toast.error(e.message); }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this person?')) return;
    try { await deletePerson(id); toast.success('Deleted'); load(); }
    catch (e) { toast.error(e.message); }
  };

  return (
    <div className="space-y-4 max-w-2xl">
      <div>
        <h2 className="text-xl font-bold text-slate-800">Personnel Master</h2>
        <p className="text-sm text-slate-500 mt-0.5">Manage artists, concept designers, weave technicians, and colourways for costing sheets.</p>
      </div>
      {loading ? (
        <div className="text-slate-400 text-sm">Loading...</div>
      ) : (
        ROLES.map(r => (
          <PersonnelSection
            key={r.key}
            role={r.key}
            label={r.label}
            people={people}
            onAdd={handleAdd}
            onEdit={handleEdit}
            onDelete={handleDelete}
          />
        ))
      )}
    </div>
  );
}
