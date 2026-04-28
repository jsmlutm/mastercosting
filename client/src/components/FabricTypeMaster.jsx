import React, { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { fetchFabricTypes, createFabricType, updateFabricType, deleteFabricType } from '../api/fabricTypes.js';

export default function FabricTypeMaster() {
  const [types, setTypes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [newName, setNewName] = useState('');
  const [newDcc, setNewDcc] = useState(190);
  const [editId, setEditId] = useState(null);
  const [editName, setEditName] = useState('');
  const [editDcc, setEditDcc] = useState(190);

  const load = () => {
    fetchFabricTypes()
      .then(setTypes)
      .catch(() => toast.error('Failed to load fabric types'))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  const handleAdd = async (e) => {
    e.preventDefault();
    if (!newName.trim()) return;
    try {
      await createFabricType({ name: newName.trim(), express_direct_conversion_cost: parseFloat(newDcc) || 190 });
      setNewName('');
      setNewDcc(190);
      load();
      toast.success('Fabric type added');
    } catch (err) { toast.error(err.message); }
  };

  const handleEdit = async (e) => {
    e.preventDefault();
    if (!editName.trim()) return;
    try {
      await updateFabricType(editId, { name: editName.trim(), express_direct_conversion_cost: parseFloat(editDcc) || 190 });
      setEditId(null);
      load();
      toast.success('Fabric type updated');
    } catch (err) { toast.error(err.message); }
  };

  const handleDelete = async (id, name) => {
    if (!window.confirm(`Delete "${name}"?`)) return;
    try {
      await deleteFabricType(id);
      load();
      toast.success('Fabric type deleted');
    } catch (err) { toast.error(err.message); }
  };

  return (
    <div className="space-y-4 max-w-2xl">
      <div>
        <h2 className="text-xl font-bold text-slate-800">Fabric Type Master</h2>
        <p className="text-sm text-slate-500 mt-0.5">Manage fabric types and their Express Direct Conversion Cost.</p>
      </div>

      <div className="card">
        <h4 className="font-semibold text-slate-700 mb-3">Fabric Types</h4>

        {loading ? (
          <p className="text-sm text-slate-400">Loading…</p>
        ) : (
          <ul className="space-y-2 mb-4">
            {types.length === 0 && (
              <li className="text-sm text-slate-400 italic">No fabric types added yet.</li>
            )}
            {types.map(ft => (
              <li key={ft.id} className="flex items-center gap-2">
                {editId === ft.id ? (
                  <form onSubmit={handleEdit} className="flex items-center gap-2 flex-1">
                    <input
                      className="input text-sm flex-1"
                      value={editName}
                      onChange={e => setEditName(e.target.value)}
                      placeholder="Fabric type name"
                      autoFocus
                    />
                    <div className="flex items-center gap-1">
                      <label className="text-xs text-slate-500 whitespace-nowrap">Express DCC (₹)</label>
                      <input
                        type="number" step="1"
                        className="input text-sm font-mono w-24"
                        value={editDcc}
                        onChange={e => setEditDcc(e.target.value)}
                      />
                    </div>
                    <button type="submit" className="btn-primary text-xs px-3 py-1.5">Save</button>
                    <button type="button" onClick={() => setEditId(null)} className="btn-secondary text-xs px-3 py-1.5">Cancel</button>
                  </form>
                ) : (
                  <>
                    <span className="flex-1 text-sm text-slate-800 font-medium">{ft.name}</span>
                    <span className="text-xs text-slate-500 font-mono">Express DCC: ₹{ft.express_direct_conversion_cost}</span>
                    <button
                      onClick={() => { setEditId(ft.id); setEditName(ft.name); setEditDcc(ft.express_direct_conversion_cost); }}
                      className="text-xs text-teal-600 hover:text-teal-700 font-medium px-2"
                    >Edit</button>
                    <button
                      onClick={() => handleDelete(ft.id, ft.name)}
                      className="text-xs text-red-400 hover:text-red-600 font-medium px-2"
                    >Delete</button>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}

        <form onSubmit={handleAdd} className="flex items-center gap-2 pt-3 border-t border-slate-100">
          <input
            className="input text-sm flex-1"
            value={newName}
            onChange={e => setNewName(e.target.value)}
            placeholder="New fabric type name"
          />
          <div className="flex items-center gap-1">
            <label className="text-xs text-slate-500 whitespace-nowrap">Express DCC (₹)</label>
            <input
              type="number" step="1"
              className="input text-sm font-mono w-24"
              value={newDcc}
              onChange={e => setNewDcc(e.target.value)}
            />
          </div>
          <button type="submit" className="btn-primary text-xs px-3 py-1.5">Add</button>
        </form>
      </div>
    </div>
  );
}
