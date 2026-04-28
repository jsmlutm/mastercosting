import React, { useEffect, useState, useCallback } from 'react';
import toast from 'react-hot-toast';
import * as XLSX from 'xlsx';
import { fetchFinishings, createFinishing, updateFinishing, deleteFinishing, bulkDeleteFinishings } from '../api/finishings.js';

const EMPTY_FORM = { process_name: '', cost: 0, vendor_name: '', vendor_code: '', remarks: '' };

function FinishingModal({ initial, onSave, onClose }) {
  const [form, setForm] = useState(initial || EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.process_name.trim()) return toast.error('Process name is required');
    setSaving(true);
    try {
      await onSave(form);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-md">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <h3 className="font-semibold text-slate-800">{initial ? 'Edit Finishing Process' : 'Add Finishing Process'}</h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 text-xl">×</button>
        </div>
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div>
            <label className="label">Process Name *</label>
            <input className="input" value={form.process_name} onChange={e => set('process_name', e.target.value)} required />
          </div>
          <div>
            <label className="label">Cost (₹)</label>
            <input className="input font-mono" type="number" step="0.01" value={form.cost} onChange={e => set('cost', parseFloat(e.target.value) || 0)} />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="label">Vendor Name</label>
              <input className="input" value={form.vendor_name || ''} onChange={e => set('vendor_name', e.target.value)} />
            </div>
            <div>
              <label className="label">Vendor Code</label>
              <input className="input font-mono" value={form.vendor_code || ''} onChange={e => set('vendor_code', e.target.value)} />
            </div>
          </div>
          <div>
            <label className="label">Remarks</label>
            <input className="input" value={form.remarks || ''} onChange={e => set('remarks', e.target.value)} />
          </div>
          <div className="flex gap-3 pt-2">
            <button type="submit" disabled={saving} className="btn-primary flex-1">
              {saving ? 'Saving...' : 'Save'}
            </button>
            <button type="button" onClick={onClose} className="btn-secondary">Cancel</button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function FinishingList() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [modal, setModal] = useState(null);
  const [selected, setSelected] = useState(new Set());

  const load = useCallback(async () => {
    setLoading(true);
    setSelected(new Set());
    try {
      setItems(await fetchFinishings(search));
    } catch (e) {
      toast.error('Failed to load finishing processes');
    } finally {
      setLoading(false);
    }
  }, [search]);

  const allSelected = items.length > 0 && selected.size === items.length;
  const toggleAll = () => setSelected(allSelected ? new Set() : new Set(items.map(i => i.id)));
  const toggleOne = (id) => setSelected(s => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const handleBulkDelete = async () => {
    if (!window.confirm(`Delete ${selected.size} selected process${selected.size > 1 ? 'es' : ''}?`)) return;
    try {
      await bulkDeleteFinishings([...selected]);
      toast.success(`Deleted ${selected.size} process${selected.size > 1 ? 'es' : ''}`);
      load();
    } catch (e) {
      toast.error(e.message);
    }
  };

  useEffect(() => { load(); }, [load]);

  const handleSave = async (form) => {
    try {
      if (modal && modal.id) {
        await updateFinishing(modal.id, form);
        toast.success('Finishing process updated');
      } else {
        await createFinishing(form);
        toast.success('Finishing process created');
      }
      setModal(null);
      load();
    } catch (e) {
      toast.error(e.message);
    }
  };

  const handleDelete = async (item) => {
    if (!window.confirm(`Delete finishing process "${item.process_name}"?`)) return;
    try {
      await deleteFinishing(item.id);
      toast.success('Finishing process deleted');
      load();
    } catch (e) {
      toast.error(e.message);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-800">Finishing Processes</h2>
          <p className="text-sm text-slate-500 mt-0.5">
            {loading ? 'Loading...' : `Showing ${items.length} processes`}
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
              const rows = items.map(item => ({
                'Process Name': item.process_name,
                'Cost (₹)': item.cost || 0,
                'Vendor Name': item.vendor_name || '',
                'Vendor Code': item.vendor_code || '',
                'Remarks': item.remarks || '',
              }));
              const ws = XLSX.utils.json_to_sheet(rows);
              const wb = XLSX.utils.book_new();
              XLSX.utils.book_append_sheet(wb, ws, 'FinishingList');
              XLSX.writeFile(wb, `JSML_FinishingList_${new Date().toISOString().slice(0, 10)}.xlsx`);
            }}
            disabled={items.length === 0}
            className="btn-secondary disabled:opacity-40"
          >
            ⬇ Export Excel
          </button>
          <button onClick={() => setModal('add')} className="btn-primary">+ Add Process</button>
        </div>
      </div>

      <div className="card p-0 overflow-hidden">
        <div className="p-4 border-b border-slate-100">
          <input
            className="input max-w-sm"
            placeholder="Search processes..."
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>

        <table className="w-full text-sm">
          <thead>
            <tr>
              <th className="table-th w-8">
                <input type="checkbox" checked={allSelected} onChange={toggleAll} className="w-4 h-4 rounded text-teal-600 cursor-pointer" />
              </th>
              <th className="table-th">Process Name</th>
              <th className="table-th text-right">Cost (₹)</th>
              <th className="table-th">Vendor</th>
              <th className="table-th">Vendor Code</th>
              <th className="table-th">Remarks</th>
              <th className="table-th text-right">Actions</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              [...Array(6)].map((_, i) => (
                <tr key={i}>
                  {[...Array(7)].map((_, j) => (
                    <td key={j} className="table-td">
                      <div className="h-3 bg-slate-200 rounded animate-pulse" />
                    </td>
                  ))}
                </tr>
              ))
            ) : items.length === 0 ? (
              <tr>
                <td colSpan={7} className="table-td text-center text-slate-400 py-12">
                  {search ? 'No processes match your search' : 'No finishing processes yet.'}
                </td>
              </tr>
            ) : items.map((item) => (
              <tr key={item.id} className={`hover:bg-slate-50 transition-colors ${selected.has(item.id) ? 'bg-teal-50' : ''}`}>
                <td className="table-td">
                  <input type="checkbox" checked={selected.has(item.id)} onChange={() => toggleOne(item.id)} className="w-4 h-4 rounded text-teal-600 cursor-pointer" />
                </td>
                <td className="table-td font-medium">{item.process_name}</td>
                <td className="table-td text-right font-mono">₹{(item.cost || 0).toFixed(2)}</td>
                <td className="table-td text-slate-500 text-xs">{item.vendor_name || '—'}</td>
                <td className="table-td font-mono text-xs">{item.vendor_code || '—'}</td>
                <td className="table-td text-slate-400 text-xs">{item.remarks || '—'}</td>
                <td className="table-td text-right">
                  <div className="flex items-center justify-end gap-2">
                    <button onClick={() => setModal(item)} className="text-teal-600 hover:text-teal-700 font-medium text-xs">Edit</button>
                    <button onClick={() => handleDelete(item)} className="text-red-500 hover:text-red-600 font-medium text-xs">Delete</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {modal && (
        <FinishingModal
          initial={modal === 'add' ? null : modal}
          onSave={handleSave}
          onClose={() => setModal(null)}
        />
      )}
    </div>
  );
}
