import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { fetchVelvetStructures, deleteVelvetStructure } from '../api/velvetStructures.js';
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

export default function VelvetStructureList() {
  const navigate = useNavigate();
  const [structures, setStructures] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try { setStructures(await fetchVelvetStructures()); }
    catch (e) { toast.error('Failed to load velvet structures'); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  const handleDelete = async (s) => {
    if (!window.confirm(`Delete velvet structure "${s.jsml_code || s.id}"?`)) return;
    try { await deleteVelvetStructure(s.id); toast.success('Deleted'); load(); }
    catch (e) { toast.error(e.message); }
  };

  const handleCreateCosting = (s) => {
    navigate(`/velvet-costings/new?structure_id=${s.id}`);
  };

  const filtered = structures.filter(s =>
    (s.jsml_code || '').toLowerCase().includes(search.toLowerCase()) ||
    (s.design_name || '').toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-4 max-w-6xl">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-800">Velvet Calculator</h2>
          <p className="text-sm text-slate-500 mt-0.5">Calculate theoretical velvet fabric weight from loom construction details</p>
        </div>
        <button onClick={() => navigate('/velvet-structures/new')} className="btn-primary">+ New Calculation</button>
      </div>

      <div className="card p-3">
        <input
          className="input text-sm w-72"
          placeholder="Search by JSML code or design name…"
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
      </div>

      {loading ? (
        <div className="text-slate-400 text-sm">Loading…</div>
      ) : filtered.length === 0 ? (
        <div className="card text-center text-slate-400 py-12">
          {search ? 'No matching velvet structures.' : 'No velvet structures yet. Click "+ New Calculation" to start.'}
        </div>
      ) : (
        <div className="card p-0 overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200">
                <th className="table-th">JSML Code</th>
                <th className="table-th">Design Name</th>
                <th className="table-th">Artist</th>
                <th className="table-th">Colorway</th>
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
                  <td className="table-td font-mono font-semibold text-teal-700">{s.jsml_code || '—'}</td>
                  <td className="table-td">{s.design_name || '—'}</td>
                  <td className="table-td text-slate-500">{s.artist || '—'}</td>
                  <td className="table-td text-slate-500">{s.colorway || '—'}</td>
                  <td className="table-td text-slate-500">{s.date || '—'}</td>
                  <td className="table-td text-right font-mono">{s.fabric_wt_per_mtr ? s.fabric_wt_per_mtr.toFixed(2) : '—'}</td>
                  <td className="table-td text-right font-mono">{s.costing_wt_per_mtr ? s.costing_wt_per_mtr.toFixed(2) : '—'}</td>
                  <td className="table-td"><CompositionBar json={s.composition_json} /></td>
                  <td className="table-td">
                    {s.velvet_costing_id ? (
                      <button onClick={() => navigate(`/velvet-costings/${s.velvet_costing_id}`)} className="text-xs text-teal-600 hover:text-teal-700 font-medium">View →</button>
                    ) : (
                      <button
                        onClick={() => handleCreateCosting(s)}
                        className="text-xs text-blue-600 hover:text-blue-700 font-medium"
                      >
                        → Create
                      </button>
                    )}
                  </td>
                  <td className="table-td">
                    <div className="flex gap-2 justify-end">
                      <button onClick={() => navigate(`/velvet-structures/${s.id}`)} className="text-xs text-teal-600 hover:text-teal-700 font-medium">View</button>
                      <button onClick={() => navigate(`/velvet-structures/${s.id}/edit`)} className="text-xs text-slate-500 hover:text-slate-700 font-medium">Edit</button>
                      <button onClick={() => window.open(`/api/structures/${s.id}/print-card?type=velvet`, '_blank', 'noopener')} className="text-xs text-indigo-500 hover:text-indigo-700 font-medium">Print</button>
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
