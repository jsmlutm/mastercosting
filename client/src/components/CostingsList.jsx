import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import * as XLSX from 'xlsx';
import { fetchCostings, deleteCosting } from '../api/costings.js';
import { fetchVelvetCostings, deleteVelvetCosting } from '../api/velvetCostings.js';

const formatINR = (v) =>
  v != null && v !== 0
    ? new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(v)
    : '—';

const fmtDate = (d) => d
  ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
  : '—';

const FABRIC_COLS = [
  { key: 'design_code', label: 'Design Code',    align: 'left',  sortFn: (a, b) => a.design_code.localeCompare(b.design_code) },
  { key: 'composition', label: 'Composition',     align: 'left',  sortFn: (a, b) => (a.composition || '').localeCompare(b.composition || '') },
  { key: 'width_cms',   label: 'Width (cm)',       align: 'right', sortFn: (a, b) => (a.width_cms || 0) - (b.width_cms || 0) },
  { key: 'created_at',  label: 'Date of Costing', align: 'left',  sortFn: (a, b) => new Date(a.created_at) - new Date(b.created_at) },
  { key: 'fob_regular', label: 'FOB Regular (₹)', align: 'right', sortFn: (a, b) => (a.fob_regular || 0) - (b.fob_regular || 0) },
  { key: 'fob_express', label: 'FOB Express (₹)', align: 'right', sortFn: (a, b) => (a.fob_express || 0) - (b.fob_express || 0) },
];

function SortIcon({ dir }) {
  if (!dir) return <span className="text-slate-300 ml-1">↕</span>;
  return <span className="text-teal-500 ml-1">{dir === 'asc' ? '↑' : '↓'}</span>;
}

const FILTER_OPTS = [['all', 'All'], ['jacquard', 'Jacquard / Dobby'], ['velvet', 'Velvet']];

export default function CostingsList() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const [filterType, setFilterType] = useState(() => {
    const urlType = searchParams.get('type');
    if (urlType && ['all', 'jacquard', 'velvet'].includes(urlType)) return urlType;
    const stored = localStorage.getItem('costings_filter');
    return (stored && ['all', 'jacquard', 'velvet'].includes(stored)) ? stored : 'all';
  });

  const [costings, setCostings] = useState([]);
  const [velvetCostings, setVelvetCostings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState('created_at');
  const [sortDir, setSortDir] = useState('desc');
  const [showTypeModal, setShowTypeModal] = useState(false);
  const [showAllVersions, setShowAllVersions] = useState(false);
  const [versionFilter, setVersionFilter] = useState(null);

  const handleFilterChange = useCallback((type) => {
    setFilterType(type);
    setShowAllVersions(false);
    setVersionFilter(null);
    setSearch('');
    localStorage.setItem('costings_filter', type);
    if (type === 'all') setSearchParams({}, { replace: true });
    else setSearchParams({ type }, { replace: true });
  }, [setSearchParams]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const vers = showAllVersions ? 'all' : 'latest';
      const [fabricData, velvetData] = await Promise.all([
        filterType !== 'velvet' ? fetchCostings(vers) : Promise.resolve([]),
        filterType !== 'jacquard' ? fetchVelvetCostings(vers) : Promise.resolve([]),
      ]);
      setCostings(fabricData);
      setVelvetCostings(velvetData);
    } catch (e) {
      toast.error('Failed to load costings');
    } finally {
      setLoading(false);
    }
  }, [showAllVersions, filterType]);

  useEffect(() => { load(); }, [load]);

  const handleToggleVersions = (checked) => {
    setShowAllVersions(checked);
    setVersionFilter(null);
    setSearch('');
  };

  const handleExport = () => {
    const rows = filteredFabric.map(c => ({
      'Design Code': c.design_code,
      'Version': c.version || 1,
      'Composition': c.composition || '',
      'Width (cm)': c.width_cms || '',
      'Date of Costing': fmtDate(c.created_at),
      'FOB Regular (₹)': c.fob_regular || 0,
      'FOB Express (₹)': c.fob_express || 0,
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Costings');
    XLSX.writeFile(wb, `JSML_Costings_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  const handleDelete = async (e, c) => {
    e.stopPropagation();
    if (!window.confirm(`Delete costing "${c.design_code}" V${c.version || 1}? This cannot be undone.`)) return;
    try { await deleteCosting(c.id); toast.success('Costing deleted'); load(); }
    catch (e) { toast.error(e.message); }
  };

  const handleDeleteVelvet = async (e, c) => {
    e.stopPropagation();
    if (!window.confirm(`Delete velvet costing "${c.jvel_code}" V${c.version || 1}? This cannot be undone.`)) return;
    try { await deleteVelvetCosting(c.id); toast.success('Costing deleted'); load(); }
    catch (e) { toast.error(e.message); }
  };

  const handleSort = (key) => {
    if (sortKey === key) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortKey(key); setSortDir('asc'); }
  };

  const sortCol = FABRIC_COLS.find(c => c.key === sortKey);

  // ── Filtered / sorted: jacquard ──
  const filteredFabric = costings
    .filter(c => {
      if (showAllVersions && versionFilter && c.design_code !== versionFilter) return false;
      const q = search.toLowerCase();
      return !q || c.design_code.toLowerCase().includes(q) || (c.composition || '').toLowerCase().includes(q);
    })
    .sort((a, b) => {
      if (showAllVersions) {
        const dc = a.design_code.localeCompare(b.design_code);
        return dc !== 0 ? dc : (a.version || 1) - (b.version || 1);
      }
      const r = sortCol ? sortCol.sortFn(a, b) : 0;
      return sortDir === 'asc' ? r : -r;
    });

  // ── Filtered / sorted: velvet ──
  const filteredVelvet = velvetCostings
    .filter(c => {
      if (showAllVersions && versionFilter && c.jvel_code !== versionFilter) return false;
      const q = search.toLowerCase();
      return !q || (c.jvel_code || '').toLowerCase().includes(q) || (c.jsml_ref || '').toLowerCase().includes(q);
    })
    .sort((a, b) => {
      if (showAllVersions) {
        const dc = (a.jvel_code || '').localeCompare(b.jvel_code || '');
        return dc !== 0 ? dc : (a.version || 1) - (b.version || 1);
      }
      return new Date(b.date || 0) - new Date(a.date || 0);
    });

  // ── Combined: all ──
  const combinedAll = [
    ...costings.map(c => ({ ...c, _type: 'jacquard' })),
    ...velvetCostings.map(c => ({ ...c, _type: 'velvet' })),
  ]
    .filter(c => {
      const q = search.toLowerCase();
      if (!q) return true;
      if (c._type === 'jacquard') return c.design_code.toLowerCase().includes(q) || (c.composition || '').toLowerCase().includes(q);
      return (c.jvel_code || '').toLowerCase().includes(q) || (c.jsml_ref || '').toLowerCase().includes(q);
    })
    .sort((a, b) => {
      const dateA = new Date(a._type === 'jacquard' ? a.created_at : (a.date || a.created_at || 0));
      const dateB = new Date(b._type === 'jacquard' ? b.created_at : (b.date || b.created_at || 0));
      return dateB - dateA;
    });

  // Version groups
  const fabricGroups = showAllVersions
    ? filteredFabric.reduce((acc, c) => { if (!acc[c.design_code]) acc[c.design_code] = []; acc[c.design_code].push(c); return acc; }, {})
    : null;

  const velvetGroups = showAllVersions
    ? filteredVelvet.reduce((acc, c) => { if (!acc[c.jvel_code]) acc[c.jvel_code] = []; acc[c.jvel_code].push(c); return acc; }, {})
    : null;

  const multiVersionCount = filterType === 'velvet'
    ? (showAllVersions ? Object.keys(velvetGroups || {}).length : velvetCostings.filter(c => (c.version_count || 1) > 1).length)
    : (showAllVersions ? Object.keys(fabricGroups || {}).length : costings.filter(c => (c.version_count || 1) > 1).length);

  const countLabel = loading ? 'Loading...' : filterType === 'all'
    ? `${costings.length} jacquard, ${velvetCostings.length} velvet`
    : showAllVersions
      ? `${multiVersionCount} design${multiVersionCount !== 1 ? 's' : ''} with updated versions${versionFilter ? ` — filtered to "${versionFilter}"` : ''}`
      : filterType === 'velvet'
        ? `${filteredVelvet.length} of ${velvetCostings.length} costings`
        : `${filteredFabric.length} of ${costings.length} costings`;

  const colCount = filterType === 'all' ? 8 : 7;

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-800">All Costings</h2>
          <p className="text-sm text-slate-500 mt-0.5">{countLabel}</p>
        </div>
        <div className="flex gap-2 items-center">
          {filterType !== 'all' && (
            <label className="flex items-center gap-1.5 text-sm text-slate-500 cursor-pointer select-none">
              <input type="checkbox" checked={showAllVersions} onChange={e => handleToggleVersions(e.target.checked)} className="rounded" />
              Show version history
            </label>
          )}
          {filterType !== 'velvet' && (
            <button onClick={handleExport} disabled={filteredFabric.length === 0} className="btn-secondary disabled:opacity-40">
              ⬇ Export Excel
            </button>
          )}
          <button
            onClick={() => {
              if (filterType === 'jacquard') navigate('/costings/new');
              else if (filterType === 'velvet') navigate('/velvet-costings/new');
              else setShowTypeModal(true);
            }}
            className="btn-primary"
          >+ New Costing</button>
        </div>
      </div>

      {/* Filter buttons */}
      <div className="flex gap-0 rounded-lg overflow-hidden border border-slate-200 w-fit">
        {FILTER_OPTS.map(([val, label]) => (
          <button
            key={val}
            type="button"
            onClick={() => handleFilterChange(val)}
            className={`px-3 py-1.5 text-xs font-semibold transition-colors ${filterType === val ? 'bg-teal-600 text-white' : 'bg-white text-slate-500 hover:bg-slate-50'}`}
          >
            {label}
          </button>
        ))}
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

      <div className="card p-0 overflow-hidden">
        {/* Search bar */}
        <div className="p-4 border-b border-slate-100 flex items-center gap-3">
          <div className="relative flex-1 max-w-sm">
            <span className="absolute inset-y-0 left-3 flex items-center text-slate-400 pointer-events-none">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-4.35-4.35M17 11A6 6 0 1 1 5 11a6 6 0 0 1 12 0z" />
              </svg>
            </span>
            <input
              className="input pl-9"
              placeholder={filterType === 'velvet' ? 'Search JVEL code or JSML ref…' : 'Search design code or composition…'}
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>
          {search && (
            <button className="text-xs text-slate-400 hover:text-slate-600" onClick={() => setSearch('')}>Clear</button>
          )}
        </div>

        <div className="overflow-x-auto">
          {/* ── JACQUARD TABLE ── */}
          {filterType === 'jacquard' && (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100">
                  {FABRIC_COLS.map(col => (
                    <th
                      key={col.key}
                      className={`table-th ${showAllVersions ? '' : 'cursor-pointer select-none hover:bg-slate-100 transition-colors'} ${col.align === 'right' ? 'text-right' : 'text-left'}`}
                      onClick={showAllVersions ? undefined : () => handleSort(col.key)}
                    >
                      <span className="inline-flex items-center gap-0.5">
                        {col.align === 'right' && !showAllVersions && <SortIcon dir={sortKey === col.key ? sortDir : null} />}
                        {col.label}
                        {col.align !== 'right' && !showAllVersions && <SortIcon dir={sortKey === col.key ? sortDir : null} />}
                      </span>
                    </th>
                  ))}
                  <th className="table-th text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  [...Array(5)].map((_, i) => (
                    <tr key={i}>{[...Array(7)].map((_, j) => <td key={j} className="table-td"><div className="h-3 bg-slate-200 rounded animate-pulse" /></td>)}</tr>
                  ))
                ) : showAllVersions ? (
                  Object.keys(fabricGroups).length === 0 ? (
                    <tr><td colSpan={7} className="table-td text-center text-slate-400 py-12">{search ? 'No costings match your search.' : 'No costings have multiple versions yet.'}</td></tr>
                  ) : (
                    Object.entries(fabricGroups).flatMap(([designCode, versions]) => [
                      <tr key={`hdr-${designCode}`} className="bg-slate-50 border-t-2 border-slate-200">
                        <td colSpan={7} className="px-4 py-2">
                          <span className="font-semibold text-slate-700 font-mono text-sm">{designCode}</span>
                          <span className="ml-2 text-xs text-slate-400">{versions.length} version{versions.length !== 1 ? 's' : ''}</span>
                        </td>
                      </tr>,
                      ...versions.map(c => (
                        <tr key={c.id} className="hover:bg-teal-50/40 transition-colors cursor-pointer border-b border-slate-50 last:border-0" onClick={() => navigate(`/costings/${c.id}`)}>
                          <td className="table-td font-mono text-teal-700 whitespace-nowrap pl-8">
                            <span className={`text-xs font-bold px-1.5 py-0.5 rounded mr-2 ${c.is_latest ? 'bg-teal-100 text-teal-700' : 'bg-slate-100 text-slate-500'}`}>V{c.version || 1}</span>
                            {c.is_latest && <span className="text-xs text-teal-500 mr-1">Latest</span>}
                          </td>
                          <td className="table-td text-slate-600 max-w-[200px]"><span className="block truncate text-xs">{c.composition || '—'}</span></td>
                          <td className="table-td text-right font-mono">{c.width_cms || '—'}</td>
                          <td className="table-td text-slate-500 text-xs whitespace-nowrap">{fmtDate(c.created_at)}</td>
                          <td className="table-td text-right font-mono font-medium text-slate-700 whitespace-nowrap">{formatINR(c.fob_regular)}</td>
                          <td className="table-td text-right font-mono font-medium text-indigo-600 whitespace-nowrap">{formatINR(c.fob_express)}</td>
                          <td className="table-td text-right whitespace-nowrap" onClick={e => e.stopPropagation()}>
                            <div className="flex items-center justify-end gap-3">
                              <button onClick={() => navigate(`/costings/${c.id}`)} className="text-teal-600 hover:text-teal-700 font-medium text-xs">View</button>
                              {c.is_latest && <button onClick={() => navigate(`/costings/${c.id}/edit`)} className="text-slate-500 hover:text-slate-700 font-medium text-xs">Edit</button>}
                              <button onClick={(e) => handleDelete(e, c)} className="text-red-400 hover:text-red-600 font-medium text-xs">Delete</button>
                            </div>
                          </td>
                        </tr>
                      )),
                    ])
                  )
                ) : (
                  filteredFabric.length === 0 ? (
                    <tr><td colSpan={7} className="table-td text-center text-slate-400 py-12">{search ? 'No costings match your search.' : 'No costings yet. Create your first costing.'}</td></tr>
                  ) : filteredFabric.map(c => (
                    <tr key={c.id} className="hover:bg-teal-50/40 transition-colors cursor-pointer border-b border-slate-50 last:border-0" onClick={() => navigate(`/costings/${c.id}`)}>
                      <td className="table-td font-mono font-semibold text-teal-700 whitespace-nowrap">
                        {c.design_code}
                        {c.image_count > 0 && (
                          <span className="ml-1.5 inline-flex items-center text-slate-400" title={`${c.image_count} photo${c.image_count !== 1 ? 's' : ''}`}>
                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
                            </svg>
                          </span>
                        )}
                        {(c.version_count || 1) > 1 && (
                          <button
                            className="ml-2 text-xs font-semibold px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-600 hover:bg-indigo-200 transition-colors"
                            onClick={e => { e.stopPropagation(); setVersionFilter(c.design_code); setShowAllVersions(true); }}
                          >
                            {c.version_count} versions
                          </button>
                        )}
                      </td>
                      <td className="table-td text-slate-600 max-w-[200px]"><span className="block truncate text-xs">{c.composition || '—'}</span></td>
                      <td className="table-td text-right font-mono">{c.width_cms || '—'}</td>
                      <td className="table-td text-slate-500 text-xs whitespace-nowrap">{fmtDate(c.created_at)}</td>
                      <td className="table-td text-right font-mono font-medium text-slate-700 whitespace-nowrap">{formatINR(c.fob_regular)}</td>
                      <td className="table-td text-right font-mono font-medium text-indigo-600 whitespace-nowrap">{formatINR(c.fob_express)}</td>
                      <td className="table-td text-right whitespace-nowrap" onClick={e => e.stopPropagation()}>
                        <div className="flex items-center justify-end gap-3">
                          <button onClick={() => navigate(`/costings/${c.id}`)} className="text-teal-600 hover:text-teal-700 font-medium text-xs">View</button>
                          <button onClick={() => navigate(`/costings/${c.id}/edit`)} className="text-slate-500 hover:text-slate-700 font-medium text-xs">Edit</button>
                          <button onClick={(e) => handleDelete(e, c)} className="text-red-400 hover:text-red-600 font-medium text-xs">Delete</button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {/* ── VELVET TABLE ── */}
          {filterType === 'velvet' && (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100">
                  <th className="table-th">JVEL Code</th>
                  <th className="table-th">JSML Ref</th>
                  <th className="table-th text-right">Width (cm)</th>
                  <th className="table-th text-right">Kora (kg/m)</th>
                  <th className="table-th text-right">CIF ₹/m</th>
                  <th className="table-th text-right">FOB ₹/m</th>
                  <th className="table-th">Date</th>
                  <th className="table-th text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  [...Array(5)].map((_, i) => (
                    <tr key={i}>{[...Array(8)].map((_, j) => <td key={j} className="table-td"><div className="h-3 bg-slate-200 rounded animate-pulse" /></td>)}</tr>
                  ))
                ) : showAllVersions ? (
                  Object.keys(velvetGroups).length === 0 ? (
                    <tr><td colSpan={8} className="table-td text-center text-slate-400 py-12">{search ? 'No costings match your search.' : 'No velvet costings have multiple versions yet.'}</td></tr>
                  ) : (
                    Object.entries(velvetGroups).flatMap(([jvelCode, versions]) => [
                      <tr key={`hdr-${jvelCode}`} className="bg-slate-50 border-t-2 border-slate-200">
                        <td colSpan={8} className="px-4 py-2">
                          <span className="font-semibold text-slate-700 font-mono text-sm">{jvelCode}</span>
                          <span className="ml-2 text-xs text-slate-400">{versions.length} version{versions.length !== 1 ? 's' : ''}</span>
                        </td>
                      </tr>,
                      ...versions.map(c => (
                        <tr key={c.id} className="hover:bg-amber-50/40 transition-colors cursor-pointer border-b border-slate-50 last:border-0" onClick={() => navigate(`/velvet-costings/${c.id}`)}>
                          <td className="table-td font-mono text-amber-700 pl-8">
                            <span className={`text-xs font-bold px-1.5 py-0.5 rounded mr-2 ${c.is_latest ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-500'}`}>V{c.version || 1}</span>
                            {c.is_latest && <span className="text-xs text-amber-500">Latest</span>}
                          </td>
                          <td className="table-td text-slate-500">{c.jsml_ref || '—'}</td>
                          <td className="table-td text-right font-mono">{c.width_cms || '—'}</td>
                          <td className="table-td text-right font-mono">{c.weight_kora_kg != null ? Number(c.weight_kora_kg).toFixed(3) : '—'}</td>
                          <td className="table-td text-right font-mono font-semibold text-slate-700">{formatINR(c.total_cost_cif)}</td>
                          <td className="table-td text-right font-mono font-semibold text-teal-700">{formatINR(c.total_cost_fob)}</td>
                          <td className="table-td text-slate-500 text-xs whitespace-nowrap">{c.date || '—'}</td>
                          <td className="table-td text-right whitespace-nowrap" onClick={e => e.stopPropagation()}>
                            <div className="flex items-center justify-end gap-3">
                              <button onClick={() => navigate(`/velvet-costings/${c.id}`)} className="text-teal-600 hover:text-teal-700 font-medium text-xs">View</button>
                              {c.is_latest && <button onClick={() => navigate(`/velvet-costings/${c.id}/edit`)} className="text-slate-500 hover:text-slate-700 font-medium text-xs">Edit</button>}
                              <button onClick={(e) => handleDeleteVelvet(e, c)} className="text-red-400 hover:text-red-600 font-medium text-xs">Delete</button>
                            </div>
                          </td>
                        </tr>
                      )),
                    ])
                  )
                ) : (
                  filteredVelvet.length === 0 ? (
                    <tr><td colSpan={8} className="table-td text-center text-slate-400 py-12">{search ? 'No costings match your search.' : 'No velvet costings yet.'}</td></tr>
                  ) : filteredVelvet.map(c => (
                    <tr key={c.id} className="hover:bg-amber-50/40 transition-colors cursor-pointer border-b border-slate-50 last:border-0" onClick={() => navigate(`/velvet-costings/${c.id}`)}>
                      <td className="table-td font-mono font-semibold text-amber-700 whitespace-nowrap">
                        {c.jvel_code || '—'}
                        {(c.version_count || 1) > 1 && (
                          <button
                            className="ml-2 text-xs font-semibold px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-600 hover:bg-indigo-200 transition-colors"
                            onClick={e => { e.stopPropagation(); setVersionFilter(c.jvel_code); setShowAllVersions(true); }}
                          >
                            {c.version_count} versions
                          </button>
                        )}
                      </td>
                      <td className="table-td text-slate-500">{c.jsml_ref || '—'}</td>
                      <td className="table-td text-right font-mono">{c.width_cms || '—'}</td>
                      <td className="table-td text-right font-mono">{c.weight_kora_kg != null ? Number(c.weight_kora_kg).toFixed(3) : '—'}</td>
                      <td className="table-td text-right font-mono font-semibold text-slate-700">{formatINR(c.total_cost_cif)}</td>
                      <td className="table-td text-right font-mono font-semibold text-teal-700">{formatINR(c.total_cost_fob)}</td>
                      <td className="table-td text-slate-500 text-xs whitespace-nowrap">{c.date || '—'}</td>
                      <td className="table-td text-right whitespace-nowrap" onClick={e => e.stopPropagation()}>
                        <div className="flex items-center justify-end gap-3">
                          <button onClick={() => navigate(`/velvet-costings/${c.id}`)} className="text-teal-600 hover:text-teal-700 font-medium text-xs">View</button>
                          <button onClick={() => navigate(`/velvet-costings/${c.id}/edit`)} className="text-slate-500 hover:text-slate-700 font-medium text-xs">Edit</button>
                          <button onClick={(e) => handleDeleteVelvet(e, c)} className="text-red-400 hover:text-red-600 font-medium text-xs">Delete</button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}

          {/* ── ALL (COMBINED) TABLE ── */}
          {filterType === 'all' && (
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100">
                  <th className="table-th">Type</th>
                  <th className="table-th">Design Code</th>
                  <th className="table-th">JSML Ref</th>
                  <th className="table-th text-right">Width (cm)</th>
                  <th className="table-th text-right">CIF ₹/m</th>
                  <th className="table-th text-right">FOB ₹/m</th>
                  <th className="table-th">Date</th>
                  <th className="table-th text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  [...Array(6)].map((_, i) => (
                    <tr key={i}>{[...Array(8)].map((_, j) => <td key={j} className="table-td"><div className="h-3 bg-slate-200 rounded animate-pulse" /></td>)}</tr>
                  ))
                ) : combinedAll.length === 0 ? (
                  <tr><td colSpan={8} className="table-td text-center text-slate-400 py-12">{search ? 'No costings match your search.' : 'No costings yet.'}</td></tr>
                ) : combinedAll.map(c => {
                  const isVelvet = c._type === 'velvet';
                  return (
                    <tr
                      key={`${c._type}-${c.id}`}
                      className={`transition-colors cursor-pointer border-b border-slate-50 last:border-0 ${isVelvet ? 'hover:bg-amber-50/40' : 'hover:bg-teal-50/40'}`}
                      onClick={() => navigate(isVelvet ? `/velvet-costings/${c.id}` : `/costings/${c.id}`)}
                    >
                      <td className="table-td whitespace-nowrap">
                        {isVelvet
                          ? <span className="inline-flex px-1.5 py-0.5 rounded text-xs font-semibold bg-amber-100 text-amber-700">Velvet</span>
                          : <span className="inline-flex px-1.5 py-0.5 rounded text-xs font-semibold bg-teal-100 text-teal-700">Jacquard</span>
                        }
                      </td>
                      <td className="table-td font-mono font-semibold whitespace-nowrap" style={{ color: isVelvet ? '#b45309' : '#0f766e' }}>
                        {isVelvet ? (c.jvel_code || '—') : c.design_code}
                        {!isVelvet && c.image_count > 0 && (
                          <span className="ml-1.5 inline-flex items-center text-slate-400" title={`${c.image_count} photo${c.image_count !== 1 ? 's' : ''}`}>
                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 9a2 2 0 012-2h.93a2 2 0 001.664-.89l.812-1.22A2 2 0 0110.07 4h3.86a2 2 0 011.664.89l.812 1.22A2 2 0 0018.07 7H19a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V9z" />
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 13a3 3 0 11-6 0 3 3 0 016 0z" />
                            </svg>
                          </span>
                        )}
                      </td>
                      <td className="table-td text-slate-500 text-xs">{isVelvet ? (c.jsml_ref || '—') : '—'}</td>
                      <td className="table-td text-right font-mono">{c.width_cms || '—'}</td>
                      <td className="table-td text-right font-mono font-medium text-slate-700 whitespace-nowrap">
                        {isVelvet ? formatINR(c.total_cost_cif) : '—'}
                      </td>
                      <td className="table-td text-right font-mono font-medium whitespace-nowrap" style={{ color: isVelvet ? '#0f766e' : '#4338ca' }}>
                        {isVelvet ? formatINR(c.total_cost_fob) : formatINR(c.fob_regular)}
                      </td>
                      <td className="table-td text-slate-500 text-xs whitespace-nowrap">
                        {isVelvet ? (c.date || '—') : fmtDate(c.created_at)}
                      </td>
                      <td className="table-td text-right whitespace-nowrap" onClick={e => e.stopPropagation()}>
                        <div className="flex items-center justify-end gap-3">
                          <button
                            onClick={() => navigate(isVelvet ? `/velvet-costings/${c.id}` : `/costings/${c.id}`)}
                            className="text-teal-600 hover:text-teal-700 font-medium text-xs"
                          >View</button>
                          <button
                            onClick={() => navigate(isVelvet ? `/velvet-costings/${c.id}/edit` : `/costings/${c.id}/edit`)}
                            className="text-slate-500 hover:text-slate-700 font-medium text-xs"
                          >Edit</button>
                          <button
                            onClick={(e) => isVelvet ? handleDeleteVelvet(e, c) : handleDelete(e, c)}
                            className="text-red-400 hover:text-red-600 font-medium text-xs"
                          >Delete</button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* New Costing Type Modal */}
      {showTypeModal && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50" onClick={() => setShowTypeModal(false)}>
          <div className="bg-white rounded-xl shadow-xl p-8 w-80 flex flex-col gap-4" onClick={e => e.stopPropagation()}>
            <h3 className="text-lg font-semibold text-slate-800 text-center">Which type of costing?</h3>
            <button className="btn-primary w-full py-3 text-base" onClick={() => { setShowTypeModal(false); navigate('/costings/new'); }}>
              Dobby / Jacquard Costing
            </button>
            <button
              className="w-full py-3 text-base rounded-lg border border-amber-400 bg-amber-50 text-amber-800 font-semibold hover:bg-amber-100 transition-colors"
              onClick={() => { setShowTypeModal(false); navigate('/velvet-costings/new'); }}
            >
              Velvet Costing
            </button>
            <button className="text-sm text-slate-400 hover:text-slate-600 text-center" onClick={() => setShowTypeModal(false)}>Cancel</button>
          </div>
        </div>
      )}
    </div>
  );
}
