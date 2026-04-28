import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { fetchVelvetCostings, deleteVelvetCosting, duplicateVelvetCosting } from '../api/velvetCostings.js';

const fmt = (n) => n != null ? `₹${Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 })}` : '—';

export default function VelvetCostingList() {
  const navigate = useNavigate();
  const [costings, setCostings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [showAllVersions, setShowAllVersions] = useState(false);
  const [versionFilter, setVersionFilter] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try { setCostings(await fetchVelvetCostings(showAllVersions ? 'all' : 'latest')); }
    catch (e) { toast.error('Failed to load velvet costings'); }
    finally { setLoading(false); }
  }, [showAllVersions]);

  useEffect(() => { load(); }, [load]);

  const handleToggleVersions = (checked) => {
    setShowAllVersions(checked);
    setVersionFilter(null);
    setSearch('');
  };

  const handleDelete = async (c) => {
    if (!window.confirm(`Delete velvet costing "${c.jvel_code}" V${c.version || 1}?`)) return;
    try { await deleteVelvetCosting(c.id); toast.success('Deleted'); load(); }
    catch (e) { toast.error(e.message); }
  };

  const handleDuplicate = async (c) => {
    try {
      const dup = await duplicateVelvetCosting(c.id);
      toast.success('Duplicated');
      navigate(`/velvet-costings/${dup.id}/edit`);
    } catch (e) { toast.error(e.message); }
  };

  const filtered = costings.filter(c => {
    if (showAllVersions && versionFilter && c.jvel_code !== versionFilter) return false;
    const q = search.toLowerCase();
    return !q
      || (c.jvel_code || '').toLowerCase().includes(q)
      || (c.jsml_ref || '').toLowerCase().includes(q);
  });

  const groups = showAllVersions
    ? filtered.reduce((acc, c) => {
        if (!acc[c.jvel_code]) acc[c.jvel_code] = [];
        acc[c.jvel_code].push(c);
        return acc;
      }, {})
    : null;

  const multiVersionCount = showAllVersions
    ? Object.keys(groups || {}).length
    : costings.filter(c => (c.version_count || 1) > 1).length;

  return (
    <div className="space-y-4 max-w-6xl">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-800">Velvet Costings</h2>
          <p className="text-sm text-slate-500 mt-0.5">
            {loading ? 'Loading…' : showAllVersions
              ? `${multiVersionCount} design${multiVersionCount !== 1 ? 's' : ''} with updated versions${versionFilter ? ` — filtered to "${versionFilter}"` : ''}`
              : `${filtered.length} of ${costings.length} costings`}
          </p>
        </div>
        <div className="flex gap-2 items-center">
          <label className="flex items-center gap-1.5 text-sm text-slate-500 cursor-pointer select-none">
            <input type="checkbox" checked={showAllVersions} onChange={e => handleToggleVersions(e.target.checked)} className="rounded" />
            Show version history
          </label>
          <button onClick={() => navigate('/velvet-costings/new')}
            className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-white text-sm font-semibold rounded-lg shadow-sm transition-colors">
            ＋ New Velvet Costing
          </button>
        </div>
      </div>

      {/* Version filter pill */}
      {showAllVersions && versionFilter && (
        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-500">Showing versions for:</span>
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-indigo-100 text-indigo-700 text-xs font-semibold">
            {versionFilter}
            <button onClick={() => setVersionFilter(null)} className="hover:text-indigo-900 font-bold">×</button>
          </span>
        </div>
      )}

      <div className="card p-3">
        <input className="input text-sm w-72" placeholder="Search by JVEL code or JSML ref…"
          value={search} onChange={e => setSearch(e.target.value)} />
      </div>

      {loading ? (
        <div className="text-slate-400 text-sm">Loading…</div>
      ) : showAllVersions ? (
        // ── Versions view ──
        Object.keys(groups).length === 0 ? (
          <div className="card text-center text-slate-400 py-12">
            {search ? 'No matching costings.' : 'No velvet costings have multiple versions yet.'}
          </div>
        ) : (
          <div className="card p-0 overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200">
                  <th className="table-th">JVEL Code / Version</th>
                  <th className="table-th">JSML Ref</th>
                  <th className="table-th text-right">Width (cms)</th>
                  <th className="table-th text-right">CIF ₹/m</th>
                  <th className="table-th text-right">FOB ₹/m</th>
                  <th className="table-th">Date</th>
                  <th className="table-th"></th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(groups).flatMap(([jvelCode, versions]) => [
                  <tr key={`hdr-${jvelCode}`} className="bg-slate-50 border-t-2 border-slate-200">
                    <td colSpan={7} className="px-4 py-2">
                      <span className="font-semibold text-slate-700 font-mono text-sm">{jvelCode}</span>
                      <span className="ml-2 text-xs text-slate-400">{versions.length} version{versions.length !== 1 ? 's' : ''}</span>
                    </td>
                  </tr>,
                  ...versions.map(c => (
                    <tr key={c.id} className="border-t border-slate-100 hover:bg-amber-50/40">
                      <td className="table-td font-mono text-amber-700 pl-8">
                        <span className={`text-xs font-bold px-1.5 py-0.5 rounded mr-2 ${c.is_latest ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-500'}`}>
                          V{c.version || 1}
                        </span>
                        {c.is_latest && <span className="text-xs text-amber-500">Latest</span>}
                      </td>
                      <td className="table-td text-slate-500">{c.jsml_ref || '—'}</td>
                      <td className="table-td text-right font-mono">{c.width_cms || '—'}</td>
                      <td className="table-td text-right font-mono font-semibold text-slate-700">{fmt(c.total_cost_cif)}</td>
                      <td className="table-td text-right font-mono font-semibold text-teal-700">{fmt(c.total_cost_fob)}</td>
                      <td className="table-td text-slate-500">{c.date || '—'}</td>
                      <td className="table-td">
                        <div className="flex gap-2 justify-end">
                          <button onClick={() => navigate(`/velvet-costings/${c.id}`)} className="text-xs text-teal-600 hover:text-teal-700 font-medium">View</button>
                          {c.is_latest && <button onClick={() => navigate(`/velvet-costings/${c.id}/edit`)} className="text-xs text-slate-500 hover:text-slate-700 font-medium">Edit</button>}
                          <button onClick={() => handleDelete(c)} className="text-xs text-red-400 hover:text-red-600 font-medium">Delete</button>
                        </div>
                      </td>
                    </tr>
                  )),
                ])}
              </tbody>
            </table>
          </div>
        )
      ) : (
        // ── Default view ──
        filtered.length === 0 ? (
          <div className="card text-center text-slate-400 py-12">
            {search ? 'No matching costings.' : 'No velvet costings yet. Click "+ New Velvet Costing" to start.'}
          </div>
        ) : (
          <div className="card p-0 overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200">
                  <th className="table-th">JVEL Code</th>
                  <th className="table-th">JSML Ref</th>
                  <th className="table-th text-right">Width (cms)</th>
                  <th className="table-th text-right">Kora (kg/m)</th>
                  <th className="table-th text-right">CIF ₹/m</th>
                  <th className="table-th text-right">FOB ₹/m</th>
                  <th className="table-th">Date</th>
                  <th className="table-th"></th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(c => (
                  <tr key={c.id} className="border-t border-slate-100 hover:bg-slate-50">
                    <td className="table-td font-mono font-semibold text-amber-700">
                      <div className="flex items-center gap-2">
                        <span className="inline-flex px-1.5 py-0.5 rounded text-xs font-semibold bg-amber-100 text-amber-700">VELVET</span>
                        {c.jvel_code || '—'}
                        {(c.version_count || 1) > 1 && (
                          <button
                            className="text-xs font-semibold px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-600 hover:bg-indigo-200 transition-colors"
                            onClick={e => { e.stopPropagation(); setVersionFilter(c.jvel_code); setShowAllVersions(true); }}
                            title="Show all versions"
                          >
                            {c.version_count} versions
                          </button>
                        )}
                      </div>
                    </td>
                    <td className="table-td text-slate-500">{c.jsml_ref || '—'}</td>
                    <td className="table-td text-right font-mono">{c.width_cms || '—'}</td>
                    <td className="table-td text-right font-mono">{c.weight_kora_kg != null ? Number(c.weight_kora_kg).toFixed(3) : '—'}</td>
                    <td className="table-td text-right font-mono font-semibold text-slate-700">{fmt(c.total_cost_cif)}</td>
                    <td className="table-td text-right font-mono font-semibold text-teal-700">{fmt(c.total_cost_fob)}</td>
                    <td className="table-td text-slate-500">{c.date || '—'}</td>
                    <td className="table-td">
                      <div className="flex gap-2 justify-end">
                        <button onClick={() => navigate(`/velvet-costings/${c.id}`)} className="text-xs text-teal-600 hover:text-teal-700 font-medium">View</button>
                        <button onClick={() => navigate(`/velvet-costings/${c.id}/edit`)} className="text-xs text-slate-500 hover:text-slate-700 font-medium">Edit</button>
                        <button onClick={() => handleDuplicate(c)} className="text-xs text-blue-500 hover:text-blue-700 font-medium">Dup</button>
                        <button onClick={() => handleDelete(c)} className="text-xs text-red-400 hover:text-red-600 font-medium">Delete</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      )}
    </div>
  );
}
