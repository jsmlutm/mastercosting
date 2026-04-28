import React, { useEffect, useState, useCallback } from 'react';
import toast from 'react-hot-toast';
import * as XLSX from 'xlsx';
import { fetchYarns, createYarn, updateYarn, deleteYarn, bulkDeleteYarns } from '../api/yarns.js';

const FIBRE_TYPES = [
  'Polyester', 'Recycled Polyester', 'FR Polyester', 'Spun Polyester',
  'Viscose', 'Filament Viscose', 'Ecovera Spun Viscose',
  'Cotton', 'BCI Cotton',
  'Silk', 'Linen', 'Wool', 'Nylon', 'Acrylic', 'Bamboo', 'Modal',
  'Cupro/Bemberg', 'Zari/Metallic', 'Zari', 'Lurex', 'Other',
];

const FIBRE_PILL_COLOURS = {
  Polyester: 'bg-blue-100 text-blue-800',
  'Recycled Polyester': 'bg-blue-200 text-blue-900',
  'FR Polyester': 'bg-indigo-100 text-indigo-800',
  'Spun Polyester': 'bg-sky-100 text-sky-800',
  Viscose: 'bg-purple-100 text-purple-800',
  'Filament Viscose': 'bg-purple-200 text-purple-900',
  'Ecovera Spun Viscose': 'bg-fuchsia-100 text-fuchsia-800',
  Cotton: 'bg-green-100 text-green-800',
  'BCI Cotton': 'bg-emerald-100 text-emerald-800',
  Silk: 'bg-amber-100 text-amber-800',
  Linen: 'bg-teal-100 text-teal-800',
  Wool: 'bg-red-100 text-red-800',
  Nylon: 'bg-cyan-100 text-cyan-800',
  Acrylic: 'bg-orange-100 text-orange-800',
  Bamboo: 'bg-lime-100 text-lime-800',
  Modal: 'bg-violet-100 text-violet-800',
  'Cupro/Bemberg': 'bg-pink-100 text-pink-800',
  'Zari/Metallic': 'bg-slate-100 text-slate-700',
  Zari: 'bg-yellow-100 text-yellow-800',
  Lurex: 'bg-yellow-200 text-yellow-900',
  Other: 'bg-gray-100 text-gray-700',
};

const EMPTY_FORM = {
  sap_code: '', yarn_name: '', finishing_process: '', finishing_cost: 0,
  cost_per_kg: 0, dyeing_cost: 0, variation_buffer_pct: 0.15, vendor_name: '', remarks: '',
  composition: [],
};

function YarnModal({ initial, onSave, onClose }) {
  const [form, setForm] = useState(initial || EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const addFibre = () => set('composition', [...form.composition, { fibre_type: FIBRE_TYPES[0], percentage: 0 }]);
  const removeFibre = (i) => set('composition', form.composition.filter((_, idx) => idx !== i));
  const setFibre = (i, updates) => set('composition', form.composition.map((c, idx) => idx === i ? { ...c, ...updates } : c));

  const total = form.composition.reduce((s, c) => s + (parseFloat(c.percentage) || 0), 0);
  const totalOk = Math.abs(total - 100) < 0.01;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.sap_code.trim() || !form.yarn_name.trim()) {
      return toast.error('SAP Code and Yarn Name are required');
    }
    if (form.composition.length > 0 && !totalOk) {
      if (!window.confirm(`Composition total is ${total.toFixed(1)}% (must equal 100%). Save anyway?`)) return;
    }
    setSaving(true);
    try { await onSave(form); }
    finally { setSaving(false); }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-xl max-h-[90vh] flex flex-col">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between flex-shrink-0">
          <h3 className="font-semibold text-slate-800">{initial ? 'Edit Yarn' : 'Add New Yarn'}</h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 text-xl">×</button>
        </div>
        <form onSubmit={handleSubmit} className="p-6 space-y-4 overflow-y-auto">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">SAP Code *</label>
              <input className="input font-mono" value={form.sap_code} onChange={e => set('sap_code', e.target.value)} required />
            </div>
            <div>
              <label className="label">Yarn Name *</label>
              <input className="input" value={form.yarn_name} onChange={e => set('yarn_name', e.target.value)} required />
            </div>
            <div>
              <label className="label">Finishing Process</label>
              <input className="input" value={form.finishing_process || ''} onChange={e => set('finishing_process', e.target.value)} />
            </div>
            <div>
              <label className="label">Finishing Cost (₹)</label>
              <input className="input font-mono" type="number" step="0.01" value={form.finishing_cost} onChange={e => set('finishing_cost', parseFloat(e.target.value) || 0)} />
            </div>
            <div>
              <label className="label">Cost per KG (₹)</label>
              <input className="input font-mono" type="number" step="0.01" value={form.cost_per_kg} onChange={e => set('cost_per_kg', parseFloat(e.target.value) || 0)} />
            </div>
            <div>
              <label className="label">Dyeing Cost (₹)</label>
              <input className="input font-mono" type="number" step="0.01" value={form.dyeing_cost} onChange={e => set('dyeing_cost', parseFloat(e.target.value) || 0)} />
            </div>
            <div>
              <label className="label">Variation Buffer %</label>
              <input className="input font-mono" type="number" step="0.01" value={form.variation_buffer_pct} onChange={e => set('variation_buffer_pct', parseFloat(e.target.value) || 0)} />
            </div>
            <div>
              <label className="label">Vendor Name</label>
              <input className="input" value={form.vendor_name || ''} onChange={e => set('vendor_name', e.target.value)} />
            </div>
            <div className="col-span-2">
              <label className="label">Remarks</label>
              <input className="input" value={form.remarks || ''} onChange={e => set('remarks', e.target.value)} />
            </div>
          </div>

          {/* Composition */}
          <div className="border-t border-slate-100 pt-4">
            <p className="text-sm font-semibold text-slate-700 mb-3">Composition</p>
            {form.composition.length > 0 && (
              <table className="w-full text-sm mb-2">
                <thead>
                  <tr className="bg-slate-50">
                    <th className="table-th">Fibre Type</th>
                    <th className="table-th w-28 text-right">Percentage (%)</th>
                    <th className="table-th w-8"></th>
                  </tr>
                </thead>
                <tbody>
                  <datalist id="fibre-type-list">
                    {FIBRE_TYPES.map(ft => <option key={ft} value={ft} />)}
                  </datalist>
                  {form.composition.map((c, i) => (
                    <tr key={i} className="border-t border-slate-100">
                      <td className="px-2 py-1.5">
                        <input
                          list="fibre-type-list"
                          className="input text-sm"
                          value={c.fibre_type}
                          onChange={e => setFibre(i, { fibre_type: e.target.value })}
                          placeholder="Type or select fibre..."
                        />
                      </td>
                      <td className="px-2 py-1.5">
                        <input
                          type="number" min="0" max="100" step="0.1"
                          className="input font-mono text-right text-sm"
                          value={c.percentage}
                          onChange={e => setFibre(i, { percentage: parseFloat(e.target.value) || 0 })}
                        />
                      </td>
                      <td className="px-2 py-1.5 text-center">
                        <button type="button" onClick={() => removeFibre(i)} className="text-red-400 hover:text-red-600 font-bold text-lg leading-none">×</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            <div className="flex items-center justify-between">
              <button type="button" onClick={addFibre} className="text-teal-600 hover:text-teal-700 text-sm font-medium">＋ Add Fibre</button>
              {form.composition.length > 0 && (
                <span className={`text-xs font-medium ${totalOk ? 'text-green-600' : 'text-red-500'}`}>
                  Total: {total.toFixed(1)}%{totalOk ? ' ✓' : ' ✗ (must equal 100%)'}
                </span>
              )}
            </div>
          </div>

          <div className="flex gap-3 pt-2">
            <button type="submit" disabled={saving} className="btn-primary flex-1">
              {saving ? 'Saving...' : 'Save Yarn'}
            </button>
            <button type="button" onClick={onClose} className="btn-secondary">Cancel</button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function YarnList() {
  const [yarns, setYarns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [modal, setModal] = useState(null);
  const [selected, setSelected] = useState(new Set());

  const load = useCallback(async () => {
    setLoading(true);
    setSelected(new Set());
    try { setYarns(await fetchYarns(search)); }
    catch (e) { toast.error('Failed to load yarns'); }
    finally { setLoading(false); }
  }, [search]);

  const allSelected = yarns.length > 0 && selected.size === yarns.length;
  const toggleAll = () => setSelected(allSelected ? new Set() : new Set(yarns.map(y => y.id)));
  const toggleOne = (id) => setSelected(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const handleBulkDelete = async () => {
    if (!window.confirm(`Delete ${selected.size} selected yarn${selected.size > 1 ? 's' : ''}?`)) return;
    try {
      await bulkDeleteYarns([...selected]);
      toast.success(`Deleted ${selected.size} yarn${selected.size > 1 ? 's' : ''}`);
      load();
    } catch (e) { toast.error(e.message); }
  };

  useEffect(() => { load(); }, [load]);

  const handleSave = async (form) => {
    try {
      if (modal && modal.id) {
        await updateYarn(modal.id, form);
        toast.success('Yarn updated');
      } else {
        await createYarn(form);
        toast.success('Yarn created');
      }
      setModal(null);
      load();
    } catch (e) { toast.error(e.message); }
  };

  const handleDelete = async (yarn) => {
    if (!window.confirm(`Delete yarn "${yarn.sap_code} — ${yarn.yarn_name}"?`)) return;
    try {
      await deleteYarn(yarn.id);
      toast.success('Yarn deleted');
      load();
    } catch (e) { toast.error(e.message); }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-800">Yarn List</h2>
          <p className="text-sm text-slate-500 mt-0.5">
            {loading ? 'Loading...' : `Showing ${yarns.length} yarns`}
          </p>
        </div>
        <div className="flex items-center gap-3">
          {selected.size > 0 && (
            <button onClick={handleBulkDelete} className="btn-danger">
              Delete {selected.size} selected
            </button>
          )}
          <button
            onClick={() => {
              const rows = yarns.map(y => ({
                'SAP Code': y.sap_code,
                'Yarn Name': y.yarn_name,
                'Finishing Process': y.finishing_process || '',
                'Finishing Cost (₹)': y.finishing_cost || 0,
                'Cost per KG (₹)': y.cost_per_kg || 0,
                'Dyeing Cost (₹)': y.dyeing_cost || 0,
                'Variation Buffer %': ((y.variation_buffer_pct || 0) * 100).toFixed(1),
                'Vendor Name': y.vendor_name || '',
                'Remarks': y.remarks || '',
                'Composition': (y.composition || []).map(c => `${c.percentage}% ${c.fibre_type}`).join(', '),
              }));
              const ws = XLSX.utils.json_to_sheet(rows);
              const wb = XLSX.utils.book_new();
              XLSX.utils.book_append_sheet(wb, ws, 'YarnList');
              XLSX.writeFile(wb, `JSML_YarnList_${new Date().toISOString().slice(0, 10)}.xlsx`);
            }}
            disabled={yarns.length === 0}
            className="btn-secondary disabled:opacity-40"
          >
            ⬇ Export Excel
          </button>
          <button onClick={() => setModal('add')} className="btn-primary">+ Add New Yarn</button>
        </div>
      </div>

      <div className="card p-0 overflow-hidden">
        <div className="p-4 border-b border-slate-100">
          <input
            className="input max-w-sm"
            placeholder="Search by SAP code or yarn name..."
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr>
                <th className="table-th w-8">
                  <input type="checkbox" checked={allSelected} onChange={toggleAll} className="w-4 h-4 rounded text-teal-600 cursor-pointer" />
                </th>
                <th className="table-th">SAP Code</th>
                <th className="table-th">Yarn Name</th>
                <th className="table-th">Composition</th>
                <th className="table-th text-right">Cost/KG</th>
                <th className="table-th text-right">Dyeing Cost</th>
                <th className="table-th">Vendor</th>
                <th className="table-th text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                [...Array(8)].map((_, i) => (
                  <tr key={i}>
                    {[...Array(8)].map((_, j) => (
                      <td key={j} className="table-td">
                        <div className="h-3 bg-slate-200 rounded animate-pulse" />
                      </td>
                    ))}
                  </tr>
                ))
              ) : yarns.length === 0 ? (
                <tr>
                  <td colSpan={8} className="table-td text-center text-slate-400 py-12">
                    {search ? 'No yarns match your search' : 'No yarns yet. Add your first yarn or import from Excel.'}
                  </td>
                </tr>
              ) : yarns.map((y) => (
                <tr key={y.id} className={`hover:bg-slate-50 transition-colors ${selected.has(y.id) ? 'bg-teal-50' : ''}`}>
                  <td className="table-td">
                    <input type="checkbox" checked={selected.has(y.id)} onChange={() => toggleOne(y.id)} className="w-4 h-4 rounded text-teal-600 cursor-pointer" />
                  </td>
                  <td className="table-td font-mono font-medium text-teal-700">{y.sap_code}</td>
                  <td className="table-td font-medium">{y.yarn_name}</td>
                  <td className="table-td">
                    {(y.composition || []).length === 0 ? (
                      <span className="text-slate-300 text-xs">—</span>
                    ) : (
                      <div className="flex flex-wrap gap-1">
                        {y.composition.map((c, i) => (
                          <span key={i} className={`inline-flex items-center px-1.5 py-0.5 rounded text-xs font-medium ${FIBRE_PILL_COLOURS[c.fibre_type] || FIBRE_PILL_COLOURS.Other}`}>
                            {c.percentage}% {c.fibre_type}
                          </span>
                        ))}
                      </div>
                    )}
                  </td>
                  <td className="table-td text-right font-mono">₹{(y.cost_per_kg || 0).toFixed(2)}</td>
                  <td className="table-td text-right font-mono">₹{(y.dyeing_cost || 0).toFixed(2)}</td>
                  <td className="table-td text-slate-500 text-xs">{y.vendor_name || '—'}</td>
                  <td className="table-td text-right">
                    <div className="flex items-center justify-end gap-2">
                      <button onClick={() => setModal(y)} className="text-teal-600 hover:text-teal-700 font-medium text-xs">Edit</button>
                      <button onClick={() => handleDelete(y)} className="text-red-500 hover:text-red-600 font-medium text-xs">Delete</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {modal && (
        <YarnModal
          initial={modal === 'add' ? null : modal}
          onSave={handleSave}
          onClose={() => setModal(null)}
        />
      )}
    </div>
  );
}
