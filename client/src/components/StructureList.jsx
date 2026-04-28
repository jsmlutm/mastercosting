import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { fetchStructures, deleteStructure, createCostingFromStructure } from '../api/structures.js';
import { FIBRE_BAR_COLOURS } from '../utils/fabricStructureCalculator.js';

function CompositionBar({ json }) {
  let comp = [];
  try { comp = JSON.parse(json || '[]'); } catch (_) {}
  if (!comp.length) return <span className="text-slate-400 text-xs">—</span>;
  return (
    <div className="flex rounded overflow-hidden h-3 w-28 gap-px">
      {comp.map(c => (
        <div
          key={c.fibre}
          style={{ width: `${c.pct}%`, backgroundColor: FIBRE_BAR_COLOURS[c.fibre] || '#d1d5db' }}
          title={`${c.fibre}: ${c.pct}%`}
        />
      ))}
    </div>
  );
}

function openPrintCards(ids) {
  const url = ids.length === 1
    ? `/api/structures/${ids[0]}/print-card`
    : `/api/structures/print-cards?ids=${ids.join(',')}`;
  window.open(url, '_blank', 'noopener');
}

export default function StructureList() {
  const navigate = useNavigate();
  const [structures, setStructures] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState('all');
  const [creatingId, setCreatingId] = useState(null);
  const [selected, setSelected] = useState(new Set());

  const load = useCallback(async () => {
    setLoading(true);
    try { setStructures(await fetchStructures()); }
    catch (e) { toast.error('Failed to load structures'); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleDelete = async (s) => {
    if (!window.confirm(`Delete structure "${s.jsml_code || s.id}"?`)) return;
    try { await deleteStructure(s.id); toast.success('Deleted'); load(); }
    catch (e) { toast.error(e.message); }
  };

  const handleCreateCosting = async (s) => {
    if (!window.confirm('This will create a new costing pre-filled with the calculated weights and yarn lines from this structure. Continue?')) return;
    setCreatingId(s.id);
    try {
      const { costing, warnings } = await createCostingFromStructure(s.id);
      if (warnings?.length) {
        warnings.forEach(w => toast(w, { icon: '⚠️', duration: 6000 }));
      }
      toast.success('Costing created');
      navigate(`/costings/${costing.id}/edit`);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setCreatingId(null);
    }
  };

  const filtered = structures.filter(s =>
    ((s.jsml_code || '').toLowerCase().includes(search.toLowerCase()) ||
     (s.design_name || '').toLowerCase().includes(search.toLowerCase())) &&
    (filterType === 'all' || (s.fabric_type || 'jacquard') === filterType)
  );

  const toggleSelect = (id) => {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    if (selected.size === filtered.length && filtered.length > 0) {
      setSelected(new Set());
    } else {
      setSelected(new Set(filtered.map(s => s.id)));
    }
  };

  const allSelected = filtered.length > 0 && selected.size === filtered.length;

  return (
    <div className="space-y-4 max-w-6xl">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-800">Structure Calculator</h2>
          <p className="text-sm text-slate-500 mt-0.5">Calculate theoretical fabric weight from loom construction details</p>
        </div>
        <button onClick={() => navigate('/structures/new')} className="btn-primary">＋ New Calculation</button>
      </div>

      <div className="card p-3 flex items-center gap-3 flex-wrap">
        <input className="input text-sm w-72" placeholder="Search by JSML code or design name…"
          value={search} onChange={e => setSearch(e.target.value)} />
        <div className="flex gap-0 rounded-lg overflow-hidden border border-slate-200">
          {[['all', 'All'], ['jacquard', 'Jacquard'], ['velvet', 'Velvet']].map(([val, label]) => (
            <button key={val} type="button"
              onClick={() => setFilterType(val)}
              className={`px-3 py-1.5 text-xs font-semibold transition-colors ${
                filterType === val ? 'bg-teal-600 text-white' : 'bg-white text-slate-500 hover:bg-slate-50'
              }`}
            >{label}</button>
          ))}
        </div>
        {selected.size > 0 && (
          <button
            onClick={() => openPrintCards([...selected])}
            className="ml-auto flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg transition-colors"
          >
            Print {selected.size} Selected Card{selected.size !== 1 ? 's' : ''}
          </button>
        )}
      </div>

      {loading ? (
        <div className="text-slate-400 text-sm">Loading…</div>
      ) : filtered.length === 0 ? (
        <div className="card text-center text-slate-400 py-12">
          {search ? 'No matching structures.' : 'No structures yet. Click "+ New Calculation" to start.'}
        </div>
      ) : (
        <div className="card p-0 overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200">
                <th className="table-th w-8">
                  <input type="checkbox" checked={allSelected} onChange={toggleSelectAll}
                    className="rounded border-slate-300 text-teal-600 cursor-pointer" />
                </th>
                <th className="table-th">JSML Code</th>
                <th className="table-th w-24">Type</th>
                <th className="table-th">Design Name</th>
                <th className="table-th">Done By</th>
                <th className="table-th">Date</th>
                <th className="table-th text-right">Fabric Wt (g/m)</th>
                <th className="table-th text-right">Costing Wt (g/m)</th>
                <th className="table-th">Composition</th>
                <th className="table-th">Costing</th>
                <th className="table-th"></th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(s => (
                <tr key={s.id} className="border-t border-slate-100 hover:bg-slate-50">
                  <td className="table-td">
                    <input type="checkbox" checked={selected.has(s.id)} onChange={() => toggleSelect(s.id)}
                      className="rounded border-slate-300 text-teal-600 cursor-pointer" />
                  </td>
                  <td className="table-td font-mono font-semibold text-teal-700">{s.jsml_code || '—'}</td>
                  <td className="table-td">
                    <span className={`inline-flex px-2 py-0.5 rounded text-xs font-semibold ${
                      (s.fabric_type || 'jacquard') === 'velvet'
                        ? 'bg-purple-100 text-purple-700'
                        : 'bg-teal-50 text-teal-700'
                    }`}>
                      {(s.fabric_type || 'jacquard') === 'velvet' ? 'Velvet' : (s.fabric_type_name || 'Jacquard')}
                    </span>
                  </td>
                  <td className="table-td">{s.design_name || '—'}</td>
                  <td className="table-td text-slate-500">{s.done_by || '—'}</td>
                  <td className="table-td text-slate-500">{s.date || '—'}</td>
                  <td className="table-td text-right font-mono">{s.fabric_wt_per_mtr ? s.fabric_wt_per_mtr.toFixed(2) : '—'}</td>
                  <td className="table-td text-right font-mono">{s.costing_wt_per_mtr ? s.costing_wt_per_mtr.toFixed(2) : '—'}</td>
                  <td className="table-td"><CompositionBar json={s.composition_json} /></td>
                  <td className="table-td">
                    {s.fabric_type === 'velvet' ? (
                      s.velvet_costing_id ? (
                        <button onClick={() => navigate(`/velvet-costings/${s.velvet_costing_id}`)} className="text-xs text-amber-600 hover:text-amber-700 font-medium">View →</button>
                      ) : (
                        <button onClick={() => navigate(`/velvet-costings/new?structure_id=${s.id}&source_type=fabric`)} className="text-xs text-amber-500 hover:text-amber-700 font-medium">→ Create</button>
                      )
                    ) : (
                      s.fabric_costing_id ? (
                        <button onClick={() => navigate(`/costings/${s.fabric_costing_id}`)} className="text-xs text-teal-600 hover:text-teal-700 font-medium">View →</button>
                      ) : (
                        <button
                          onClick={() => handleCreateCosting(s)}
                          disabled={creatingId === s.id}
                          className="text-xs text-blue-600 hover:text-blue-700 font-medium disabled:opacity-40"
                        >
                          {creatingId === s.id ? 'Creating…' : '→ Create'}
                        </button>
                      )
                    )}
                  </td>
                  <td className="table-td">
                    <div className="flex gap-2 justify-end">
                      <button onClick={() => navigate(`/structures/${s.id}`)} className="text-xs text-teal-600 hover:text-teal-700 font-medium">View</button>
                      <button onClick={() => navigate(`/structures/${s.id}/edit`)} className="text-xs text-slate-500 hover:text-slate-700 font-medium">Edit</button>
                      <button onClick={() => openPrintCards([s.id])} className="text-xs text-indigo-500 hover:text-indigo-700 font-medium">Print</button>
                      <button onClick={() => handleDelete(s)} className="text-xs text-red-400 hover:text-red-600 font-medium">Delete</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
