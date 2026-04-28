import React, { useEffect, useState, useRef } from 'react';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import toast from 'react-hot-toast';
import { fetchVelvetStructure, createVelvetStructure, updateVelvetStructure } from '../api/velvetStructures.js';
import { fetchYarns } from '../api/yarns.js';
import { calculateVelvetStructure, FIBRE_COLOURS, FIBRE_BAR_COLOURS } from '../utils/velvetStructureCalculator.js';

const today = new Date().toISOString().slice(0, 10);

const DEFAULTS = {
  jsml_code: '', design_name: '', reference: '', technical: '',
  artist: '', concept: '', colorway: '',
  date: today, remarks: '', finish_given: '',
  fabric_width_cms: '',
  finished_width_cms: '',
  size_width_4rep: '',
  size_width_2rep: '',
  picks: '',
  epi: '',
  warp_wastage_pct: 12,
  woven_ppc: '',
  weft_wastage_cms: 19,
  pile_yarn_wastage_gms: 0,
  phy_wt: '',
  actual_height_cms: '',
};

function Num({ value, onChange, placeholder = '', step = 'any', readOnly = false, className = '', allowEmpty = false }) {
  return (
    <input
      type="number" step={step}
      className={`input font-mono text-sm w-full ${readOnly ? 'bg-slate-50 text-slate-500 cursor-default' : ''} ${className}`}
      value={value ?? ''}
      onChange={readOnly ? undefined : (e => {
        const v = e.target.value;
        if (allowEmpty && v === '') { onChange(''); return; }
        onChange(parseFloat(v) || 0);
      })}
      readOnly={readOnly}
      placeholder={placeholder}
    />
  );
}

function CalcCell({ value, decimals = 2 }) {
  return (
    <td className="px-2 py-1.5 text-right font-mono text-xs text-slate-400 bg-slate-50">
      {value != null && !isNaN(value) ? value.toFixed(decimals) : '—'}
    </td>
  );
}

function AutoField({ label, value, decimals = 2, suffix = '' }) {
  return (
    <div>
      <label className="label text-slate-400">{label} (auto)</label>
      <input
        type="text" readOnly
        className="input font-mono text-sm bg-slate-50 text-slate-500 cursor-default"
        value={value != null && !isNaN(value) && value !== '' ? (typeof value === 'number' ? value.toFixed(decimals) + suffix : value + suffix) : '—'}
      />
    </div>
  );
}

function YarnCombobox({ yarns, value, onChange, placeholder }) {
  const [search, setSearch] = useState(value || '');
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => { setSearch(value || ''); }, [value]);

  useEffect(() => {
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const filtered = (yarns || []).filter(y =>
    search.length < 2 ? false :
    (y.yarn_name || '').toLowerCase().includes(search.toLowerCase()) ||
    (y.sap_code || '').toLowerCase().includes(search.toLowerCase())
  ).slice(0, 12);

  return (
    <div ref={ref} className="relative">
      <input
        type="text"
        className="input text-sm w-full"
        placeholder={placeholder || 'Search yarn…'}
        value={search}
        onChange={e => { setSearch(e.target.value); setOpen(true); onChange(e.target.value, null); }}
        onFocus={() => search.length >= 2 && setOpen(true)}
      />
      {open && filtered.length > 0 && (
        <div className="absolute z-50 bg-white border border-slate-200 rounded-lg shadow-lg mt-1 w-72 max-h-52 overflow-y-auto">
          {filtered.map(y => (
            <button key={y.id} type="button"
              className="w-full text-left px-3 py-2 text-sm hover:bg-teal-50 flex flex-col"
              onMouseDown={() => { setSearch(y.sap_code); setOpen(false); onChange(y.yarn_name, y.id); }}>
              <span className="font-mono font-semibold text-teal-700 truncate">{y.sap_code}</span>
              <span className="text-xs text-slate-500">{y.yarn_name}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function VelvetStructureForm() {
  const navigate = useNavigate();
  const { id } = useParams();
  const location = useLocation();
  const isEdit = Boolean(id);
  const isViewMode = Boolean(id) && !location.pathname.endsWith('/edit');

  const [form, setForm] = useState(DEFAULTS);
  const [warpYarns, setWarpYarns] = useState([
    { yarn_type: 'ground', quality: '', yarn_id: null, denier: 0, total_ends: 0, fabric_weight_gms: 0 },
    { yarn_type: 'pile',   quality: '', yarn_id: null, denier: 0, total_ends: 0, fabric_weight_gms: 0, costing_weight_override: null },
  ]);
  const [weftYarns, setWeftYarns] = useState([]);
  const [yarns, setYarns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [linkedCostingId, setLinkedCostingId] = useState(null);

  useEffect(() => { fetchYarns().then(setYarns).catch(() => {}); }, []);

  useEffect(() => {
    const loadStructure = async () => {
      if (!isEdit) { setLoading(false); return; }
      setLoading(true);
      const s = await fetchVelvetStructure(id);
      const { warp_yarns, weft_yarns, fabric_costing_id, ...rest } = s;
      setForm({ ...DEFAULTS, ...rest });
      setWarpYarns((warp_yarns || []).map(y => ({
        yarn_type: y.yarn_type || 'ground',
        quality: y.quality || '',
        yarn_id: y.yarn_id ?? null,
        denier: y.denier || 0,
        total_ends: y.total_ends || 0,
        fabric_weight_gms: y.fabric_weight_gms || 0,
        // Restore pile costing override (NULL = no override, use auto-calc)
        ...(y.yarn_type === 'pile' ? { costing_weight_override: y.costing_weight_override ?? null } : {}),
      })));
      setWeftYarns((weft_yarns || []).map(y => ({
        id: y.id,
        quality: y.quality || '',
        yarn_id: y.yarn_id ?? null,
        denier: y.denier || 0,
        total_picks: y.total_picks || 0,
      })));
      setLinkedCostingId(fabric_costing_id || null);
      setLoading(false);
    };
    loadStructure().catch(() => { toast.error('Failed to load'); setLoading(false); });
  }, [id, isViewMode]);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));
  const setWarp = (i, k, v) => setWarpYarns(ys => ys.map((y, idx) => idx === i ? { ...y, [k]: v } : y));
  const setWeft = (i, k, v) => setWeftYarns(ys => ys.map((y, idx) => idx === i ? { ...y, [k]: v } : y));

  // B. Auto-calculated fabric width: total ground ends / epi * 2.54
  const totalGroundEnds = warpYarns
    .filter(y => y.yarn_type === 'ground')
    .reduce((s, y) => s + (parseInt(y.total_ends) || 0), 0);
  const totalAllEnds = warpYarns.reduce((s, y) => s + (parseInt(y.total_ends) || 0), 0);
  const epiVal = parseFloat(form.epi) || 0;
  const fabricWidthCms = (totalGroundEnds > 0 && epiVal > 0) ? (totalGroundEnds / epiVal) * 2.54 : 0;

  // Live calculation
  const calc = calculateVelvetStructure({
    fabricWidthCms,
    warpWastagePct: parseFloat(form.warp_wastage_pct) || 0,
    wovenPpc: parseFloat(form.woven_ppc) || 0,
    weftWastageCms: parseFloat(form.weft_wastage_cms) || 0,
    actualHeightCms: parseFloat(form.actual_height_cms) || 0,
    picks: parseInt(form.picks) || 0,
    pileYarnWastageGms: parseFloat(form.pile_yarn_wastage_gms) || 0,
    phyWt: parseFloat(form.phy_wt) || 0,
    warpYarns: warpYarns.map(y => ({
      yarn_type: y.yarn_type,
      quality: y.quality,
      denier: parseFloat(y.denier) || 0,
      total_ends: parseInt(y.total_ends) || 0,
      fabric_weight_gms: parseFloat(y.fabric_weight_gms) || 0,
    })),
    weftYarns: weftYarns.map(y => ({
      quality: y.quality,
      denier: parseFloat(y.denier) || 0,
      total_picks: parseInt(y.total_picks) || 0,
    })),
  });

  const totalWeftPicks = weftYarns.reduce((s, y) => s + (parseInt(y.total_picks) || 0), 0);

  // Separate warp totals by type
  const groundWarpResults = calc.warpYarnResults.filter(y => y.yarn_type === 'ground');
  const pileWarpResults = calc.warpYarnResults.filter(y => y.yarn_type === 'pile');
  const totalGroundFabricWt = groundWarpResults.reduce((s, y) => s + (y.fabricWeightGms || 0), 0);
  const totalGroundCostingWt = groundWarpResults.reduce((s, y) => s + (y.costingWeightGms || 0), 0);
  const totalPileFabricWt = pileWarpResults.reduce((s, y) => s + (y.fabricWeightGms || 0), 0);

  // Effective pile costing wt: uses per-yarn override when set, otherwise distributes wastage equally
  const pileCountTotal = warpYarns.filter(y => y.yarn_type === 'pile').length;
  const pileYarnWastageGms = parseFloat(form.pile_yarn_wastage_gms) || 0;
  const effectivePileCostingWt = warpYarns.reduce((s, y, i) => {
    if (y.yarn_type !== 'pile') return s;
    const fabricWt = parseFloat(y.fabric_weight_gms) || 0;
    const autoCalc = fabricWt + (pileCountTotal > 0 ? pileYarnWastageGms / pileCountTotal : 0);
    return s + (y.costing_weight_override != null ? y.costing_weight_override : autoCalc);
  }, 0);
  const effectiveTotalWarpCostingWt = totalGroundCostingWt + effectivePileCostingWt;
  const effectiveCostingWtPerMtr = effectiveTotalWarpCostingWt + calc.totalWeftCostingWeight;

  const buildPayload = () => ({
    ...form,
    fabric_width_cms: fabricWidthCms,
    // finished_width_cms is user-entered (already in form)
    final_ppc: calc.finalPpc,
    avg_ppc: calc.avgPpc,
    calculated_height_cms: calc.calculatedHeightCms,
    crimp_pct: calc.crimpPct,
    fabric_wt_per_mtr: calc.fabricWtPerMtr,
    costing_wt_per_mtr: effectiveCostingWtPerMtr,
    composition_json: JSON.stringify(calc.composition),
    ground_composition_json: JSON.stringify(calc.groundComposition),
    pile_composition_json: JSON.stringify(calc.pileComposition),
    warp_yarns: calc.warpYarnResults.map((y, i) => ({
      yarn_type: warpYarns[i]?.yarn_type || 'ground',
      quality: warpYarns[i]?.quality || '',
      yarn_id: warpYarns[i]?.yarn_id ?? null,
      denier: y.denier,
      total_ends: y.total_ends,
      fabric_weight_gms: y.fabricWeightGms,
      costing_weight_gms: y.costingWeightGms,
      costing_weight_override: warpYarns[i]?.yarn_type === 'pile'
        ? (warpYarns[i]?.costing_weight_override ?? null)
        : null,
    })),
    weft_yarns: calc.weftYarnResults.map((y, i) => ({
      quality: weftYarns[i]?.quality || '',
      yarn_id: weftYarns[i]?.yarn_id ?? null,
      denier: y.denier,
      ppc_per_col: y.ppcPerCol || 0,
      total_picks: y.total_picks || parseInt(weftYarns[i]?.total_picks) || 0,
      fabric_weight_gms: y.fabricWeightGms,
      costing_weight_gms: y.costingWeightGms,
    })),
  });

  const handleSave = async () => {
    if (!form.jsml_code?.trim()) return toast.error('JSML Code is required');
    setSaving(true);
    try {
      if (isEdit) {
        await updateVelvetStructure(id, buildPayload());
        toast.success('Velvet structure updated');
        navigate(`/velvet-structures/${id}`);
      } else {
        const s = await createVelvetStructure(buildPayload());
        toast.success('Velvet structure saved');
        navigate(`/velvet-structures/${s.id}`);
      }
    } catch (e) { toast.error(e.message); }
    finally { setSaving(false); }
  };

  const handleSaveAndCreate = async () => {
    if (!form.jsml_code?.trim()) return toast.error('JSML Code is required');
    if (!window.confirm('This will create a new velvet costing pre-filled with the calculated weights from this structure. Continue?')) return;
    setSaving(true);
    try {
      let sid = id;
      if (isViewMode) { /* already saved */ }
      else if (isEdit) { await updateVelvetStructure(id, buildPayload()); }
      else { const s = await createVelvetStructure(buildPayload()); sid = s.id; }
      navigate(`/velvet-costings/new?structure_id=${sid}`);
    } catch (e) { toast.error(e.message); }
    finally { setSaving(false); }
  };

  if (loading) return <div className="flex items-center justify-center h-64 text-slate-400">Loading…</div>;

  return (
    <div className="space-y-6 max-w-6xl pb-12">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-800">
            {isViewMode ? 'Velvet Structure Details' : isEdit ? 'Edit Velvet Structure' : 'New Velvet Structure Calculation'}
          </h2>
          {linkedCostingId && (
            <button onClick={() => navigate(`/costings/${linkedCostingId}`)} className="text-sm text-teal-600 hover:text-teal-700 mt-0.5">
              View linked costing →
            </button>
          )}
        </div>
        <div className="flex gap-3">
          {isViewMode ? (
            <>
              <button onClick={() => navigate('/velvet-structures')} className="btn-secondary">Back</button>
              <button onClick={() => navigate(`/velvet-structures/${id}/edit`)} className="btn-secondary">Edit</button>
              <button onClick={() => window.open(`/api/structures/${id}/print-card?type=velvet`, '_blank', 'noopener')} className="btn-secondary">Print Card</button>
              {!linkedCostingId && (
                <button onClick={handleSaveAndCreate} disabled={saving} className="btn-primary">
                  {saving ? 'Creating…' : 'Create Costing'}
                </button>
              )}
            </>
          ) : (
            <>
              <button onClick={() => navigate(-1)} className="btn-secondary">Cancel</button>
              <button onClick={handleSave} disabled={saving} className="btn-secondary">
                {saving ? 'Saving…' : 'Save Structure'}
              </button>
              <button onClick={handleSaveAndCreate} disabled={saving} className="btn-primary">
                {saving ? 'Saving…' : 'Save & Create Costing'}
              </button>
            </>
          )}
        </div>
      </div>

      {/* Section A – Identity */}
      <div className="card">
        <h3 className="font-semibold text-slate-700 mb-4">A. Identity</h3>
        <div className="grid grid-cols-4 gap-4">
          <div>
            <label className="label">JSML Code {!isViewMode && '*'}</label>
            <input className="input font-mono" value={form.jsml_code} readOnly={isViewMode}
              onChange={e => set('jsml_code', e.target.value)} placeholder="e.g. VRLT01A" />
          </div>
          <div className="col-span-2">
            <label className="label">Design Name</label>
            <input className="input" value={form.design_name} readOnly={isViewMode}
              onChange={e => set('design_name', e.target.value)} placeholder="e.g. VELVET-BLOOM" />
          </div>
          <div>
            <label className="label">Date</label>
            <input className="input" type="date" value={form.date} readOnly={isViewMode}
              onChange={e => set('date', e.target.value)} />
          </div>
          <div>
            <label className="label">Reference</label>
            <input className="input" value={form.reference} readOnly={isViewMode}
              onChange={e => set('reference', e.target.value)} placeholder="e.g. REF-123" />
          </div>
          <div>
            <label className="label">Technical</label>
            <input className="input" value={form.technical} readOnly={isViewMode}
              onChange={e => set('technical', e.target.value)} />
          </div>
          <div>
            <label className="label">Artist</label>
            <input className="input" value={form.artist} readOnly={isViewMode}
              onChange={e => set('artist', e.target.value)} />
          </div>
          <div>
            <label className="label">Concept</label>
            <input className="input" value={form.concept} readOnly={isViewMode}
              onChange={e => set('concept', e.target.value)} />
          </div>
          <div>
            <label className="label">Colorway</label>
            <input className="input" value={form.colorway} readOnly={isViewMode}
              onChange={e => set('colorway', e.target.value)} />
          </div>
          <div>
            <label className="label">Remarks</label>
            <input className="input" value={form.remarks} readOnly={isViewMode}
              onChange={e => set('remarks', e.target.value)} />
          </div>
          <div>
            <label className="label">Finish Given</label>
            <input className="input" value={form.finish_given} readOnly={isViewMode}
              onChange={e => set('finish_given', e.target.value)} />
          </div>
        </div>
      </div>

      {/* Section B – Fabric Parameters */}
      <div className="card">
        <h3 className="font-semibold text-slate-700 mb-4">B. Fabric Parameters</h3>
        <div className="grid grid-cols-2 gap-8">
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label">EPI (ends per inch)</label>
                <Num value={form.epi} onChange={v => set('epi', v)} placeholder="e.g. 200" readOnly={isViewMode} />
              </div>
              <div>
                <label className="label">Woven PPC (picks/cm)</label>
                <Num value={form.woven_ppc} onChange={v => set('woven_ppc', v)} placeholder="e.g. 80" readOnly={isViewMode} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label">Warp Wastage %</label>
                <Num value={form.warp_wastage_pct} onChange={v => set('warp_wastage_pct', v)} readOnly={isViewMode} />
              </div>
              <div>
                <label className="label">Weft Wastage (cms)</label>
                <Num value={form.weft_wastage_cms} onChange={v => set('weft_wastage_cms', v)} readOnly={isViewMode} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label">Pile Yarn Wastage (gms)</label>
                <Num value={form.pile_yarn_wastage_gms} onChange={v => set('pile_yarn_wastage_gms', v)} readOnly={isViewMode} />
              </div>
            </div>
          </div>
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <AutoField label="Reed Width (cms)" value={fabricWidthCms > 0 ? fabricWidthCms : null} />
              <div>
                <label className="label">Finished Width (cms)</label>
                <Num value={form.finished_width_cms} onChange={v => set('finished_width_cms', v)} placeholder="e.g. 140" readOnly={isViewMode} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <AutoField label="Final PPC" value={calc.finalPpc > 0 ? calc.finalPpc : null} />
              <AutoField label="Avg PPC" value={calc.avgPpc > 0 ? calc.avgPpc : null} />
            </div>
          </div>
        </div>
      </div>

      {/* Section C – Design Repeat */}
      <div className="card">
        <h3 className="font-semibold text-slate-700 mb-4">C. Design Repeat</h3>
        <div className="grid grid-cols-3 gap-4">
          <div>
            <label className="label">Size Width (4 rep)</label>
            <Num value={form.size_width_4rep} onChange={v => set('size_width_4rep', v)} step="1" readOnly={isViewMode} />
          </div>
          <div>
            <label className="label">Size Width (2 rep)</label>
            <Num value={form.size_width_2rep} onChange={v => set('size_width_2rep', v)} step="1" readOnly={isViewMode} />
          </div>
          <div>
            <label className="label">Picks (total weft in design repeat)</label>
            <Num value={form.picks} onChange={v => set('picks', v)} step="1" readOnly={isViewMode} />
          </div>
          <AutoField label="Calculated Height (cms)" value={calc.calculatedHeightCms > 0 ? calc.calculatedHeightCms : null} />
          <div>
            <label className="label">Actual Height (cms)</label>
            <Num value={form.actual_height_cms} onChange={v => set('actual_height_cms', v)} placeholder="e.g. 33" readOnly={isViewMode} />
          </div>
          <AutoField label="Crimp %" value={form.actual_height_cms ? calc.crimpPct : null} suffix="%" />
        </div>
      </div>

      {/* Section D – Warp Yarn Lines */}
      <div className="card">
        <h3 className="font-semibold text-slate-700 mb-4">D. Warp Yarn Lines</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50">
                <th className="table-th w-8 text-center">#</th>
                <th className="table-th w-24">Type</th>
                <th className="table-th">Quality</th>
                <th className="table-th w-24 text-right">Denier</th>
                <th className="table-th w-28 text-right">Total Ends</th>
                <th className="table-th w-36 text-right">Fabric Wt g/m</th>
                <th className="table-th w-36 text-right">Costing Wt g/m</th>
                {!isViewMode && <th className="table-th w-8"></th>}
              </tr>
            </thead>
            <tbody>
              {warpYarns.map((y, i) => {
                const r = calc.warpYarnResults[i] || {};
                const groundCount = warpYarns.filter(w => w.yarn_type === 'ground').length;
                const pileCount   = warpYarns.filter(w => w.yarn_type === 'pile').length;
                const isFirstGround = y.yarn_type === 'ground' && warpYarns.findIndex(w => w.yarn_type === 'ground') === i;
                const isFirstPile   = y.yarn_type === 'pile'   && warpYarns.findIndex(w => w.yarn_type === 'pile')   === i;
                const canRemove = !(isFirstGround && groundCount === 1) && !(isFirstPile && pileCount === 1);
                const isPile = y.yarn_type === 'pile';
                const autoCalcCostingWt = isPile
                  ? (parseFloat(y.fabric_weight_gms) || 0) + (pileCountTotal > 0 ? pileYarnWastageGms / pileCountTotal : 0)
                  : (calc.warpYarnResults[i]?.costingWeightGms || 0);
                const effectiveCostingWt = isPile && y.costing_weight_override != null
                  ? y.costing_weight_override
                  : autoCalcCostingWt;
                return (
                  <tr key={i} className={`border-t border-slate-100 ${isPile ? 'bg-amber-50/30' : ''}`}>
                    <td className="px-2 py-1.5 text-center text-slate-400 text-xs">{i + 1}</td>
                    <td className="px-2 py-1.5">
                      <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-semibold ${isPile ? 'bg-amber-100 text-amber-800' : 'bg-blue-100 text-blue-800'}`}>
                        {isPile ? 'Pile' : 'Ground'}
                      </span>
                    </td>
                    <td className="px-2 py-1.5">
                      {isViewMode
                        ? <span className="text-sm text-slate-700">{y.quality || '—'}</span>
                        : <YarnCombobox yarns={yarns} value={y.quality}
                            onChange={(name, yid) => setWarpYarns(ys => ys.map((r, idx) => idx === i ? { ...r, quality: name, yarn_id: yid } : r))}
                            placeholder="Search yarn…" />
                      }
                    </td>
                    <td className="px-2 py-1.5"><Num value={y.denier} onChange={v => setWarp(i, 'denier', v)} readOnly={isViewMode} /></td>
                    <td className="px-2 py-1.5"><Num value={y.total_ends} onChange={v => setWarp(i, 'total_ends', v)} step="1" readOnly={isViewMode} /></td>
                    <td className="px-2 py-1.5">
                      {isViewMode
                        ? <span className="font-mono text-xs text-slate-500 float-right">{(y.fabric_weight_gms || 0).toFixed(2)}</span>
                        : <Num value={y.fabric_weight_gms} onChange={v => setWarp(i, 'fabric_weight_gms', v)} readOnly={isViewMode} />
                      }
                    </td>
                    {isPile && pileCount >= 2 && !isViewMode
                      ? <td className="px-2 py-1.5">
                          <input
                            type="number" step="any"
                            value={y.costing_weight_override ?? ''}
                            placeholder={autoCalcCostingWt.toFixed(2)}
                            onChange={e => {
                              const val = e.target.value;
                              setWarp(i, 'costing_weight_override', val === '' ? null : parseFloat(val));
                            }}
                            style={{
                              width: '100%', border: '1px solid #F59E0B', borderRadius: '4px',
                              padding: '4px 8px', background: '#FFFBEB', color: '#92400E',
                              fontSize: '13px', textAlign: 'right',
                            }}
                          />
                        </td>
                      : <CalcCell value={effectiveCostingWt} />
                    }
                    {!isViewMode && (
                      <td className="px-2 py-1.5 text-center">
                        {canRemove
                          ? <button type="button" onClick={() => setWarpYarns(ys => ys.filter((_, idx) => idx !== i))}
                              className="text-red-400 hover:text-red-600 font-bold text-lg leading-none">×</button>
                          : <span className="text-slate-200 font-bold text-lg leading-none select-none">×</span>
                        }
                      </td>
                    )}
                  </tr>
                );
              })}
              {/* Ground subtotal */}
              {groundWarpResults.length > 0 && (
                <tr className="border-t border-slate-200 bg-blue-50/40 text-xs font-medium">
                  <td colSpan={4} className="px-2 py-1.5 text-blue-700">Ground Total</td>
                  <td className="px-2 py-1.5 text-right font-mono text-blue-700">{totalGroundEnds}</td>
                  <td className="px-2 py-1.5 text-right font-mono text-blue-600">{totalGroundFabricWt.toFixed(2)}</td>
                  <td className="px-2 py-1.5 text-right font-mono text-blue-600">{totalGroundCostingWt.toFixed(2)}</td>
                  {!isViewMode && <td></td>}
                </tr>
              )}
              {/* Pile subtotal — wastage distributed per pile yarn row */}
              {pileWarpResults.length > 0 && (() => {
                const pileEndsTotal = warpYarns.filter(y => y.yarn_type === 'pile').reduce((s, y) => s + (parseInt(y.total_ends) || 0), 0);
                return (
                  <tr className="border-t border-slate-200 bg-amber-50/50 text-xs font-medium">
                    <td colSpan={4} className="px-2 py-1.5 text-amber-700">
                      Pile Total <span className="font-normal text-amber-500">(incl. {pileYarnWastageGms.toFixed(1)} g wastage)</span>
                    </td>
                    <td className="px-2 py-1.5 text-right font-mono text-amber-700">{pileEndsTotal}</td>
                    <td className="px-2 py-1.5 text-right font-mono text-amber-600">{totalPileFabricWt.toFixed(2)}</td>
                    <td className="px-2 py-1.5 text-right font-mono text-amber-600">{effectivePileCostingWt.toFixed(2)}</td>
                    {!isViewMode && <td></td>}
                  </tr>
                );
              })()}
              {/* Grand total */}
              <tr className="border-t-2 border-slate-300 bg-slate-50 text-xs font-semibold">
                <td colSpan={4} className="px-2 py-1.5 text-slate-600">Grand Total Warp</td>
                <td className="px-2 py-1.5 text-right font-mono text-slate-700">{totalAllEnds}</td>
                <CalcCell value={calc.totalWarpFabricWeight} />
                <CalcCell value={effectiveTotalWarpCostingWt} />
                {!isViewMode && <td></td>}
              </tr>
            </tbody>
          </table>
        </div>
        {!isViewMode && (
          <div className="mt-3 flex gap-4">
            <button type="button"
              onClick={() => setWarpYarns(ys => [...ys, { yarn_type: 'ground', quality: '', yarn_id: null, denier: 0, total_ends: 0, fabric_weight_gms: 0 }])}
              className="text-blue-600 hover:text-blue-700 text-sm font-medium">
              + Add Ground Yarn
            </button>
            <button type="button"
              onClick={() => setWarpYarns(ys => [...ys, { yarn_type: 'pile', quality: '', yarn_id: null, denier: 0, total_ends: 0, fabric_weight_gms: 0, costing_weight_override: null }])}
              className="text-amber-600 hover:text-amber-700 text-sm font-medium">
              + Add Pile Yarn
            </button>
          </div>
        )}
      </div>

      {/* Section E – Weft Yarn Lines */}
      <div className="card">
        <h3 className="font-semibold text-slate-700 mb-4">E. Weft Yarn Lines</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50">
                <th className="table-th w-8 text-center">#</th>
                <th className="table-th">Quality</th>
                <th className="table-th w-24 text-right">Denier</th>
                <th className="table-th w-28 text-right">PPC per Col</th>
                <th className="table-th w-28 text-right">Total Picks</th>
                <th className="table-th w-36 text-right">Fabric Wt (g/m)</th>
                <th className="table-th w-36 text-right">Costing Wt (g/m)</th>
                {!isViewMode && <th className="table-th w-8"></th>}
              </tr>
            </thead>
            <tbody>
              {weftYarns.length === 0 ? (
                <tr><td colSpan={isViewMode ? 7 : 8} className="table-td text-center text-slate-400 py-6">No weft yarns added.</td></tr>
              ) : weftYarns.map((y, i) => {
                const r = calc.weftYarnResults[i] || {};
                return (
                  <tr key={y.id ?? i} className="border-t border-slate-100">
                    <td className="px-2 py-1.5 text-center text-slate-400 text-xs">{i + 1}</td>
                    <td className="px-2 py-1.5">
                      {isViewMode
                        ? <span className="text-sm text-slate-700">{y.quality || '—'}</span>
                        : <YarnCombobox
                            yarns={yarns}
                            value={y.quality}
                            onChange={(name, yid) => setWeftYarns(ys => ys.map((r, idx) => idx === i ? { ...r, quality: name, yarn_id: yid } : r))}
                            placeholder="Search yarn…"
                          />
                      }
                    </td>
                    <td className="px-2 py-1.5"><Num value={y.denier} onChange={v => setWeft(i, 'denier', v)} readOnly={isViewMode} /></td>
                    <CalcCell value={r.ppcPerCol} />
                    <td className="px-2 py-1.5"><Num value={y.total_picks} onChange={v => setWeft(i, 'total_picks', v)} step="1" readOnly={isViewMode} /></td>
                    <CalcCell value={r.fabricWeightGms} />
                    <CalcCell value={r.costingWeightGms} />
                    {!isViewMode && (
                      <td className="px-2 py-1.5 text-center">
                        <button type="button" onClick={() => setWeftYarns(ys => ys.filter((_, idx) => idx !== i))}
                          className="text-red-400 hover:text-red-600 font-bold text-lg leading-none">×</button>
                      </td>
                    )}
                  </tr>
                );
              })}
              {weftYarns.length > 0 && (
                <tr className="border-t-2 border-slate-300 bg-slate-50 text-xs font-semibold">
                  <td colSpan={4} className="px-2 py-1.5 text-slate-600">Total Picks / Total Weft</td>
                  <td className="px-2 py-1.5 text-right font-mono text-slate-700">{totalWeftPicks}</td>
                  <CalcCell value={calc.totalWeftFabricWeight} />
                  <CalcCell value={calc.totalWeftCostingWeight} />
                  {!isViewMode && <td></td>}
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {!isViewMode && (
          <button type="button"
            onClick={() => setWeftYarns(ys => [...ys, { quality: '', yarn_id: null, denier: 0, total_picks: 0 }])}
            className="mt-3 text-teal-600 hover:text-teal-700 text-sm font-medium">
            + Add Weft Yarn
          </button>
        )}
      </div>

      {/* Section F – Physical Weight */}
      <div className="card">
        <h3 className="font-semibold text-slate-700 mb-4">F. Physical Weight</h3>
        <div className="grid grid-cols-4 gap-4">
          <div>
            <label className="label">Physical Weight (g/m)</label>
            <Num value={form.phy_wt} onChange={v => set('phy_wt', v)} placeholder="e.g. 320" readOnly={isViewMode} />
          </div>
          <div>
            <label className="label text-slate-400">Fabric Wt per Mtr (= Phy Wt)</label>
            <input type="text" readOnly
              className="input font-mono text-sm bg-slate-50 text-slate-500 cursor-default"
              value={form.phy_wt ? parseFloat(form.phy_wt).toFixed(2) : '—'}
            />
          </div>
        </div>
      </div>

      {/* Section G – Calculated Results */}
      <div className="card bg-gradient-to-br from-slate-50 to-teal-50 border-teal-100">
        <h3 className="font-semibold text-slate-700 mb-4">G. Calculated Results</h3>
        <div className="grid grid-cols-2 gap-8">
          <table className="w-full text-sm">
            <thead>
              <tr>
                <th className="px-3 py-2 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider"></th>
                <th className="px-3 py-2 text-right text-xs font-semibold text-slate-500 uppercase tracking-wider">Fabric Wt</th>
                <th className="px-3 py-2 text-right text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  Costing Wt
                  <span className="ml-1 cursor-help" title="Costing weight includes wastage">ℹ️</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {[
                ['Ground Warp', totalGroundFabricWt, totalGroundCostingWt],
                ['Pile Warp', totalPileFabricWt, effectivePileCostingWt],
                ['Total Warp', calc.totalWarpFabricWeight, effectiveTotalWarpCostingWt],
                ['Total Weft', calc.totalWeftFabricWeight, calc.totalWeftCostingWeight],
              ].map(([label, fab, cost]) => (
                <tr key={label}>
                  <td className="px-3 py-2 text-sm text-slate-600">{label}</td>
                  <td className="px-3 py-2 text-right font-mono text-sm">{(fab || 0).toFixed(2)} g/m</td>
                  <td className="px-3 py-2 text-right font-mono text-sm">{(cost || 0).toFixed(2)} g/m</td>
                </tr>
              ))}
              <tr className="bg-teal-50 font-bold">
                <td className="px-3 py-2 text-sm text-slate-800">Costing Wt/Mtr</td>
                <td className="px-3 py-2 text-right font-mono text-sm text-slate-800">
                  {form.phy_wt ? parseFloat(form.phy_wt).toFixed(2) : '—'} g/m <span className="text-xs font-normal text-slate-500">(phy)</span>
                </td>
                <td className="px-3 py-2 text-right font-mono text-sm text-slate-800">{effectiveCostingWtPerMtr.toFixed(2)} g/m</td>
              </tr>
            </tbody>
          </table>
          <div className="space-y-2">
            {[
              ['Calculated Height', calc.calculatedHeightCms > 0 ? `${calc.calculatedHeightCms.toFixed(2)} cms` : '—'],
              ['Actual Height', form.actual_height_cms ? `${parseFloat(form.actual_height_cms).toFixed(2)} cms` : '—'],
              ['Crimp %', form.actual_height_cms && calc.calculatedHeightCms > 0 ? `${calc.crimpPct.toFixed(2)}%` : '—'],
              ['Final PPC', calc.finalPpc > 0 ? calc.finalPpc.toFixed(2) : '—'],
              ['Avg PPC', calc.avgPpc > 0 ? calc.avgPpc.toFixed(2) : '—'],
              ['Finished Width', form.finished_width_cms ? `${parseFloat(form.finished_width_cms).toFixed(1)} cms` : '—'],
              ['Reed Width', fabricWidthCms > 0 ? `${fabricWidthCms.toFixed(2)} cms` : '—'],
            ].map(([label, value]) => (
              <div key={label} className="flex justify-between items-center py-1.5 border-b border-slate-100">
                <span className="text-sm text-slate-500">{label}</span>
                <span className="font-mono text-sm font-semibold text-slate-700">{value}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Section H – Fabric Details (Composition) */}
      {calc.composition.length > 0 && (
        <div className="card">
          <h3 className="font-semibold text-slate-700 mb-4">H. Fabric Details</h3>
          <div className="grid grid-cols-2 gap-8">
            <div className="space-y-5">
              {calc.compositionApproximate && (
                <p className="text-xs text-amber-600">Composition is estimated from quality names (no yarn master link).</p>
              )}
              {[
                { label: 'Overall Composition', data: calc.composition, labelClass: 'text-slate-500' },
                { label: 'Ground Composition', data: calc.groundComposition || [], labelClass: 'text-blue-600' },
                { label: 'Pile Composition', data: calc.pileComposition || [], labelClass: 'text-amber-600' },
              ].filter(({ data }) => data.length > 0).map(({ label, data, labelClass }) => (
                <div key={label}>
                  <p className={`text-xs font-semibold uppercase tracking-wider mb-2 ${labelClass}`}>{label}</p>
                  <div className="space-y-1.5 mb-2">
                    {data.map(c => (
                      <div key={c.fibre} className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-slate-700 w-10">{c.pct}%</span>
                        <span className={`inline-flex items-center px-2 py-0.5 rounded text-xs font-medium w-32 justify-center ${FIBRE_COLOURS[c.fibre] || FIBRE_COLOURS.Other}`}>
                          {c.fibre}
                        </span>
                        <span className="text-xs font-mono text-slate-600 w-20">{(c.weight || 0).toFixed(1)} g/m</span>
                        <div className="flex-1 h-2 bg-slate-100 rounded overflow-hidden">
                          <div style={{ width: `${c.pct}%`, backgroundColor: FIBRE_BAR_COLOURS[c.fibre] || '#d1d5db' }} className="h-full rounded" />
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="flex rounded overflow-hidden h-3 gap-px">
                    {data.map(c => (
                      <div key={c.fibre}
                        style={{ width: `${c.pct}%`, backgroundColor: FIBRE_BAR_COLOURS[c.fibre] || '#d1d5db' }}
                        title={`${c.fibre}: ${c.pct}%`}
                      />
                    ))}
                  </div>
                </div>
              ))}
            </div>
            <div className="space-y-4">
              <div>
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1">Finished Width</p>
                <p className="font-mono text-2xl font-bold text-slate-800">
                  {form.finished_width_cms ? `${Math.round(parseFloat(form.finished_width_cms))} cms` : '—'}
                </p>
                <p className="text-xs text-slate-400 mt-0.5">User-entered finished width</p>
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1">Physical Weight</p>
                <p className="font-mono text-2xl font-bold text-slate-800">
                  {form.phy_wt ? `${parseFloat(form.phy_wt).toFixed(0)} g/m` : '—'}
                </p>
                <p className="text-xs text-slate-400 mt-0.5">User-entered physical weight</p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
