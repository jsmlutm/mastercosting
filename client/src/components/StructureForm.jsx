import React, { useEffect, useState, useRef } from 'react';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import toast from 'react-hot-toast';
import { fetchStructure, createStructure, updateStructure, createCostingFromStructure } from '../api/structures.js';
import { fetchYarns } from '../api/yarns.js';
import { fetchFinishings } from '../api/finishings.js';
import { fetchPersonnel } from '../api/personnel.js';
import { fetchFabricTypes } from '../api/fabricTypes.js';
import { calculateFabricStructure, FIBRE_COLOURS, FIBRE_BAR_COLOURS } from '../utils/fabricStructureCalculator.js';
import DesignPhotos from './DesignPhotos.jsx';
import { fetchImagesForFabricStructure, fetchImagesByTempKey, linkTempImages } from '../api/images.js';
import { fetchVelvetCostingByStructureId } from '../api/velvetCostings.js';

const today = new Date().toISOString().slice(0, 10);

const DEFAULTS = {
  jsml_code: '', design_name: '', reference: '', done_by: '', date: today,
  remarks: '', finish_given: '',
  fabric_width_cms: '', horizontal_repeat_cms: '', vertical_repeat_cms: '',
  epi: '', reed: '', ends_per_dent: '', warp_wastage_pct: 12,
  woven_ppc: '', weft_wastage_cms: 19,
  size_width: '', actual_height_cms: '',
  artist_id: null, designer_id: null, weave_technician_id: null, colourway_id: null,
  fabric_type_id: null,
  customer_name: '',
  fabric_type: 'jacquard',
  picks: '',
  phy_wt: '',
  pile_yarn_wastage_gms: 120,
  finished_width_cms: '',
};

const DEFAULT_VELVET_WARP = [
  { yarn_id: null, yarn_type: 'ground', quality: '', sap_code: '', denier: 0, total_ends: 0, fabric_weight_gms: 0 },
  { yarn_id: null, yarn_type: 'pile', quality: '', sap_code: '', denier: 0, total_ends: 0, fabric_weight_gms: 0, costing_weight_override: null },
];

// Combobox for yarn selection
function YarnCombobox({ yarns, value, onChange, placeholder }) {
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const selected = yarns.find(y => y.id === value);

  const filtered = yarns.filter(y =>
    y.yarn_name.toLowerCase().includes(search.toLowerCase()) ||
    y.sap_code.toLowerCase().includes(search.toLowerCase())
  );

  useEffect(() => {
    const handle = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', handle);
    return () => document.removeEventListener('mousedown', handle);
  }, []);

  return (
    <div className="relative" ref={ref}>
      <input
        className="input text-sm"
        value={open ? search : (selected ? `${selected.sap_code} — ${selected.yarn_name}` : '')}
        placeholder={placeholder || 'Search yarn…'}
        onFocus={() => { setOpen(true); setSearch(''); }}
        onChange={e => setSearch(e.target.value)}
      />
      {open && (
        <div className="absolute z-50 mt-1 bg-white border border-slate-200 rounded-lg shadow-xl max-h-64 overflow-y-auto min-w-[360px]">
          {filtered.length === 0
            ? <div className="px-4 py-3 text-sm text-slate-400">No matches</div>
            : filtered.slice(0, 60).map(y => (
              <button key={y.id} type="button"
                className="w-full text-left px-4 py-2 hover:bg-teal-50 border-b border-slate-100 last:border-0"
                onMouseDown={() => { onChange(y); setOpen(false); }}
              >
                <div className="text-sm font-medium text-slate-800 font-mono">{y.sap_code}</div>
                <div className="text-xs text-slate-400">{y.yarn_name}</div>
              </button>
            ))
          }
        </div>
      )}
    </div>
  );
}

// Combobox for finishing process selection
function FinishingCombobox({ finishings, value, onChange, placeholder }) {
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const selected = finishings.find(f => f.id === value);

  const filtered = finishings.filter(f =>
    f.process_name.toLowerCase().includes(search.toLowerCase())
  );

  useEffect(() => {
    const handle = (e) => { if (ref.current && !ref.current.contains(e.target)) setOpen(false); };
    document.addEventListener('mousedown', handle);
    return () => document.removeEventListener('mousedown', handle);
  }, []);

  return (
    <div className="relative" ref={ref}>
      <input
        className="input text-sm"
        value={open ? search : (selected ? `${selected.process_name} (₹${(selected.cost || 0).toFixed(2)})` : '')}
        placeholder={placeholder || 'Search finishing…'}
        onFocus={() => { setOpen(true); setSearch(''); }}
        onChange={e => setSearch(e.target.value)}
      />
      {open && (
        <div className="absolute z-50 mt-1 bg-white border border-slate-200 rounded-lg shadow-xl max-h-64 overflow-y-auto min-w-[320px]">
          {filtered.length === 0
            ? <div className="px-4 py-3 text-sm text-slate-400">No matches</div>
            : filtered.slice(0, 60).map(f => (
              <button key={f.id} type="button"
                className="w-full text-left px-4 py-2 hover:bg-teal-50 border-b border-slate-100 last:border-0"
                onMouseDown={() => { onChange(f); setOpen(false); }}
              >
                <div className="text-sm font-medium text-slate-800">{f.process_name}</div>
                <div className="text-xs text-slate-400">₹{(f.cost || 0).toFixed(2)}</div>
              </button>
            ))
          }
        </div>
      )}
    </div>
  );
}

function Num({ value, onChange, placeholder = '', step = 'any', readOnly = false }) {
  return (
    <input
      type="number" step={step}
      className={`input font-mono text-sm w-full ${readOnly ? 'bg-slate-50 text-slate-500 cursor-default' : ''}`}
      value={value ?? ''}
      onChange={readOnly ? undefined : (e => onChange(parseFloat(e.target.value) || 0))}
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

export default function StructureForm() {
  const navigate = useNavigate();
  const { id } = useParams();
  const location = useLocation();
  const isEdit = Boolean(id);
  const isViewMode = Boolean(id) && !location.pathname.endsWith('/edit');

  // Temp key for pre-save photo uploads — stable for the lifetime of this new-structure form
  const [tempKey] = useState(() => isEdit ? null : 'temp_' + Date.now());

  const [form, setForm] = useState(DEFAULTS);
  const [warpYarns, setWarpYarns] = useState([]);
  const [weftYarns, setWeftYarns] = useState([]);
  const [finishingLines, setFinishingLines] = useState([]);
  const [allYarns, setAllYarns] = useState([]);
  const [allFinishings, setAllFinishings] = useState([]);
  const [allPersonnel, setAllPersonnel] = useState([]);
  const [allFabricTypes, setAllFabricTypes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Derived: is this a velvet structure?
  const isVelvet = form.fabric_type === 'velvet';
  const [linkedCostingId, setLinkedCostingId] = useState(null);
  const [linkedVelvetCostingId, setLinkedVelvetCostingId] = useState(null);

  useEffect(() => {
    const loadMasters = async () => {
      const [yarns, fins, personnel, fabricTypes] = await Promise.all([fetchYarns(), fetchFinishings(), fetchPersonnel(), fetchFabricTypes()]);
      setAllYarns(yarns);
      setAllFinishings(fins);
      setAllPersonnel(personnel);
      setAllFabricTypes(fabricTypes);
    };

    const loadStructure = async () => {
      if (!isEdit) { setLoading(false); loadMasters(); return; }
      setLoading(true);
      await loadMasters();
      const s = await fetchStructure(id);
      const { warp_yarns, weft_yarns, finishing_lines, fabric_costing_id, ...rest } = s;
      setForm({ ...DEFAULTS, ...rest });
      setWarpYarns((warp_yarns || []).map(y => ({
        yarn_id: y.yarn_id || null,
        yarn_type: y.yarn_type || 'ground',
        quality: y.quality || '',
        sap_code: y.sap_code || '',
        denier: y.denier || 0,
        total_ends: y.total_ends || 0,
        fabric_weight_gms: y.fabric_weight_gms || 0,
        ...(y.yarn_type === 'pile' ? { costing_weight_override: y.costing_weight_override ?? null } : {}),
      })));
      const loadedWeft = (weft_yarns || []).map(y => ({
        id: y.id,
        yarn_id: y.yarn_id || null,
        quality: y.quality || '',
        sap_code: y.sap_code || '',
        denier: y.denier || 0,
        ppc_per_col: y.ppc_per_col || 0,
        total_picks: y.total_picks || 0,
        cramming: y.cramming === 1 || y.cramming === true,
      }));
      console.log('Weft yarns loaded:', loadedWeft.map(y => ({ quality: y.quality, cramming: y.cramming })));
      setWeftYarns(loadedWeft);
      setFinishingLines((finishing_lines || []).map(f => ({
        finishing_process_id: f.finishing_process_id,
        cost_override: f.cost_override ?? null,
      })));
      setLinkedCostingId(fabric_costing_id || null);
      if (rest.fabric_type === 'velvet') {
        fetchVelvetCostingByStructureId(s.id).then(r => setLinkedVelvetCostingId(r?.id || null)).catch(() => {});
      }
      setLoading(false);
    };

    loadStructure().catch(() => { toast.error('Failed to load'); setLoading(false); });
  }, [id, isViewMode]);

  const set = (k, v) => setForm(f => ({ ...f, [k]: v }));

  const setWarp = (i, k, v) => setWarpYarns(ys => ys.map((y, idx) => idx === i ? { ...y, [k]: v } : y));
  const setWeft = (i, k, v) => setWeftYarns(ys => ys.map((y, idx) => idx === i ? { ...y, [k]: v } : y));
  const setFin = (i, k, v) => setFinishingLines(ls => ls.map((l, idx) => idx === i ? { ...l, [k]: v } : l));

  const handleFabricTypeChange = (type) => {
    set('fabric_type', type);
    if (type === 'velvet') {
      setWarpYarns(prev => {
        const ground = prev.find(y => y.yarn_type === 'ground') || DEFAULT_VELVET_WARP[0];
        const pile   = prev.find(y => y.yarn_type === 'pile')   || DEFAULT_VELVET_WARP[1];
        return [{ ...DEFAULT_VELVET_WARP[0], ...ground }, { ...DEFAULT_VELVET_WARP[1], ...pile }];
      });
    }
  };

  const finishingsMap = Object.fromEntries(allFinishings.map(f => [f.id, f]));

  // Auto-calculated fabric width: Total Ends / EPI * 2.54
  const totalAllEnds = warpYarns.reduce((s, y) => s + (parseInt(y.total_ends) || 0), 0);
  const epiVal = parseFloat(form.epi) || 0;
  const fabricWidthCms = (totalAllEnds > 0 && epiVal > 0) ? (totalAllEnds / epiVal) * 2.54 : 0;

  // Live calculation
  const calc = calculateFabricStructure({
    fabricType: form.fabric_type || 'jacquard',
    picks: parseInt(form.picks) || 0,
    phyWt: parseFloat(form.phy_wt) || 0,
    pileYarnWastageGms: parseFloat(form.pile_yarn_wastage_gms) || 0,
    epi: epiVal,
    fabricWidthCms,
    warpWastagePct: parseFloat(form.warp_wastage_pct) || 0,
    wovenPpc: parseFloat(form.woven_ppc) || 0,
    weftWastageCms: parseFloat(form.weft_wastage_cms) || 0,
    actualHeightCms: parseFloat(form.actual_height_cms) || 0,
    sizeWidth: parseFloat(form.size_width) || 0,
    horizontalRepeatCms: parseFloat(form.horizontal_repeat_cms) || 0,
    warpYarns: warpYarns.map(y => ({
      quality: y.quality,
      denier: parseFloat(y.denier) || 0,
      totalEnds: parseInt(y.total_ends) || 0,
      yarnType: y.yarn_type || 'ground',
      fabricWeightGms: parseFloat(y.fabric_weight_gms) || 0,
      composition: allYarns.find(ay => ay.id === y.yarn_id)?.composition || [],
    })),
    weftYarns: weftYarns.map(y => ({
      quality: y.quality, denier: parseFloat(y.denier) || 0,
      totalPicks: parseInt(y.total_picks) || 0,
      cramming: y.cramming || false,
      composition: allYarns.find(ay => ay.id === y.yarn_id)?.composition || [],
    })),
  });

  const totalAllPicks = weftYarns.reduce((s, y) => s + (parseInt(y.total_picks) || 0), 0);

  // Effective pile costing: override when set, else distribute wastage equally per pile yarn
  const pileCountTotal = warpYarns.filter(y => y.yarn_type === 'pile').length;
  const pileYarnWastageGms = parseFloat(form.pile_yarn_wastage_gms) || 0;
  const effectivePileCostingWt = warpYarns.reduce((s, y) => {
    if (y.yarn_type !== 'pile') return s;
    const fabricWt = parseFloat(y.fabric_weight_gms) || 0;
    const autoCalc = fabricWt + (pileCountTotal > 0 ? pileYarnWastageGms / pileCountTotal : 0);
    return s + (y.costing_weight_override != null ? y.costing_weight_override : autoCalc);
  }, 0);
  const groundCostingWt = calc.warpYarnResults
    .filter((_, i) => warpYarns[i]?.yarn_type === 'ground')
    .reduce((s, r) => s + (r.costingWeightGms || 0), 0);
  const effectiveTotalWarpCostingWt = groundCostingWt + effectivePileCostingWt;
  const effectiveCostingWtPerMtr = effectiveTotalWarpCostingWt + calc.totalWeftCostingWeight;

  const buildPayload = () => {
    const payload = {
      ...form,
      fabric_width_cms: fabricWidthCms,
      finished_width_cms: calc.finishedWidthCms,
      final_ppc: calc.finalPpc,
      avg_ppc: calc.avgPpc || null,
      size_height: calc.totalPics,
      calculated_height_cms: calc.calculatedHeightCms,
      vertical_repeat_cms: parseFloat(form.actual_height_cms) || null,
      crimp_pct: calc.crimpPct,
      fabric_wt_per_mtr: calc.fabricWtPerMtr,
      costing_wt_per_mtr: form.fabric_type === 'velvet' ? effectiveCostingWtPerMtr : calc.costingWtPerMtr,
      composition_json: JSON.stringify(calc.composition),
      // velvet fields
      picks: form.fabric_type === 'velvet' ? (parseInt(form.picks) || null) : null,
      phy_wt: form.fabric_type === 'velvet' ? (parseFloat(form.phy_wt) || null) : null,
      pile_yarn_wastage_gms: form.fabric_type === 'velvet' ? (parseFloat(form.pile_yarn_wastage_gms) || 0) : 0,
      warp_yarns: calc.warpYarnResults.map((y, i) => ({
        yarn_id: warpYarns[i]?.yarn_id ?? null,
        yarn_type: warpYarns[i]?.yarn_type || 'ground',
        quality: warpYarns[i]?.quality || y.quality,
        denier: y.denier,
        total_ends: y.totalEnds,
        fabric_weight_gms: y.fabricWeightGms,
        costing_weight_gms: y.costingWeightGms,
        costing_weight_override: warpYarns[i]?.yarn_type === 'pile'
          ? (warpYarns[i]?.costing_weight_override ?? null)
          : null,
      })),
      weft_yarns: calc.weftYarnResults.map((y, i) => ({
        yarn_id: weftYarns[i]?.yarn_id ?? null,
        quality: weftYarns[i]?.quality || y.quality,
        denier: y.denier,
        ppc_per_col: y.ppcPerCol || 0,
        total_picks: y.totalPicks,
        fabric_weight_gms: y.fabricWeightGms,
        costing_weight_gms: y.costingWeightGms,
        cramming: weftYarns[i]?.cramming || false,
      })),
      finishing_lines: finishingLines.filter(f => f.finishing_process_id),
    };
    console.log('[FE SAVE] weft_yarns cramming:', payload.weft_yarns.map(y => ({ quality: y.quality, cramming: y.cramming })));
    return payload;
  };

  const handleSave = async () => {
    if (!form.jsml_code?.trim()) return toast.error('JSML Code is required');
    setSaving(true);
    try {
      if (isEdit) {
        const result = await updateStructure(id, buildPayload());
        const syncWarnings = result?.syncWarnings || [];
        if (syncWarnings.length) {
          syncWarnings.forEach(w => toast(w, { icon: '⚠️', duration: 6000 }));
          toast.success('Structure updated (costing synced with warnings)');
        } else if (result?.fabric_costing_id) {
          toast.success('Structure updated — linked costing synced');
        } else {
          toast.success('Structure updated');
        }
        navigate(`/structures/${id}`);
      } else {
        const s = await createStructure(buildPayload());
        if (tempKey) await linkTempImages(tempKey, s.id).catch(() => {});
        toast.success('Structure saved');
        navigate(`/structures/${s.id}`);
      }
    } catch (e) { toast.error(e.message); }
    finally { setSaving(false); }
  };

  const handleSaveAndCreate = async () => {
    if (!form.jsml_code?.trim()) return toast.error('JSML Code is required');
    if (!window.confirm('This will create a new costing pre-filled with the calculated weights and yarn lines from this structure. Continue?')) return;
    setSaving(true);
    try {
      let sid = id;
      if (isViewMode) { /* already saved, use existing id */ }
      else if (isEdit) { await updateStructure(id, buildPayload()); }
      else {
        const s = await createStructure(buildPayload());
        sid = s.id;
        if (tempKey) await linkTempImages(tempKey, sid).catch(() => {});
      }
      if (isVelvet) {
        navigate(`/velvet-costings/new?structure_id=${sid}&source_type=fabric`);
      } else {
        const { costing, warnings } = await createCostingFromStructure(sid);
        if (warnings?.length) warnings.forEach(w => toast(w, { icon: '⚠️', duration: 6000 }));
        toast.success('Costing created');
        navigate(`/costings/${costing.id}/edit`);
      }
    } catch (e) { toast.error(e.message); }
    finally { setSaving(false); }
  };

  if (loading) return <div className="flex items-center justify-center h-64 text-slate-400">Loading…</div>;

  return (
    <div className="space-y-6 max-w-6xl pb-12">
      {/* Fabric Type Toggle */}
      {!isViewMode ? (
        <div className="flex gap-0 rounded-lg overflow-hidden border border-slate-200 w-fit">
          {[{ value: 'jacquard', label: 'Jacquard / Dobby' }, { value: 'velvet', label: 'Velvet' }].map(opt => (
            <button key={opt.value} type="button"
              onClick={() => handleFabricTypeChange(opt.value)}
              className={`px-5 py-2 text-sm font-semibold transition-colors ${
                form.fabric_type === opt.value ? 'bg-teal-600 text-white' : 'bg-white text-slate-500 hover:bg-slate-50'
              }`}
            >{opt.label}</button>
          ))}
        </div>
      ) : (
        <span className={`inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold ${
          isVelvet ? 'bg-purple-100 text-purple-700' : 'bg-teal-100 text-teal-700'
        }`}>
          {isVelvet ? 'Velvet' : 'Jacquard / Dobby'}
        </span>
      )}

      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-800">
            {isViewMode ? 'Structure Details' : isEdit ? 'Edit Structure' : 'New Structure Calculation'}
          </h2>
          {isVelvet && linkedVelvetCostingId && (
            <button onClick={() => navigate(`/velvet-costings/${linkedVelvetCostingId}`)} className="text-sm text-teal-600 hover:text-teal-700 mt-0.5">
              View linked costing →
            </button>
          )}
          {!isVelvet && linkedCostingId && (
            <button onClick={() => navigate(`/costings/${linkedCostingId}`)} className="text-sm text-teal-600 hover:text-teal-700 mt-0.5">
              View linked costing →
            </button>
          )}
        </div>
        <div className="flex gap-3">
          {isViewMode ? (
            <>
              <button onClick={() => navigate('/structures')} className="btn-secondary">Back</button>
              <button onClick={() => navigate(`/structures/${id}/edit`)} className="btn-secondary">Edit</button>
              <button
                onClick={() => window.open(`/api/structures/${id}/print-card`, '_blank', 'noopener')}
                className="btn-secondary"
              >
                Print Card
              </button>
              {!(isVelvet ? linkedVelvetCostingId : linkedCostingId) && (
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
              {!(isVelvet && linkedVelvetCostingId) && (
                <button onClick={handleSaveAndCreate} disabled={saving} className="btn-primary">
                  {saving ? 'Saving…' : 'Save & Create Costing'}
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Section A – Identity */}
      <div className="card">
        <h3 className="font-semibold text-slate-700 mb-4">A. Identity</h3>
        <div className="grid grid-cols-4 gap-4">
          <div>
            <label className="label">Type of Fabric</label>
            {isVelvet
              ? <input className="input bg-slate-50 text-slate-500 cursor-default" readOnly value="Velvet" />
              : isViewMode
                ? <input className="input bg-slate-50 text-slate-500 cursor-default" readOnly
                    value={allFabricTypes.find(ft => ft.id === form.fabric_type_id)?.name || '—'} />
                : <select
                    className="input"
                    value={form.fabric_type_id ?? ''}
                    onChange={e => set('fabric_type_id', e.target.value ? parseInt(e.target.value) : null)}
                  >
                    <option value="">— Select —</option>
                    {allFabricTypes.map(ft => <option key={ft.id} value={ft.id}>{ft.name}</option>)}
                  </select>
            }
          </div>
          <div>
            <label className="label">JSML Code {!isViewMode && '*'}</label>
            <input className="input font-mono" value={form.jsml_code} readOnly={isViewMode} onChange={e => set('jsml_code', e.target.value)} placeholder="e.g. VRMA01A" />
          </div>
          <div className="col-span-2">
            <label className="label">Design Name</label>
            <input className="input" value={form.design_name} readOnly={isViewMode} onChange={e => set('design_name', e.target.value)} placeholder="e.g. PROPOSTE-19" />
          </div>
          <div>
            <label className="label">Date</label>
            <input className="input" type="date" value={form.date} readOnly={isViewMode} onChange={e => set('date', e.target.value)} />
          </div>
          <div>
            <label className="label">Reference</label>
            <input className="input" value={form.reference} readOnly={isViewMode} onChange={e => set('reference', e.target.value)} placeholder="e.g. VEERA/MADHU" />
          </div>
          <div>
            <label className="label">Remarks</label>
            <input className="input" value={form.remarks} readOnly={isViewMode} onChange={e => set('remarks', e.target.value)} />
          </div>
          <div>
            <label className="label">Customer Name</label>
            <input className="input" value={form.customer_name || ''} readOnly={isViewMode} onChange={e => set('customer_name', e.target.value)} placeholder="e.g. Sarita Handa" />
          </div>
        </div>
      </div>

      {/* Design Photos — upload works before saving via temp key */}
      <DesignPhotos
        fetchFn={isEdit
          ? () => fetchImagesForFabricStructure(id)
          : () => fetchImagesByTempKey(tempKey)
        }
        uploadParams={isViewMode ? null : isEdit
          ? { entity_type: 'fabric_structure', entity_id: parseInt(id) }
          : { temp_key: tempKey }
        }
        readOnly={isViewMode}
      />

      {/* Section A2 – Designer Details */}
      <div className="card">
        <h3 className="font-semibold text-slate-700 mb-4">A2. Designer Details</h3>
        <div className="grid grid-cols-4 gap-4">
          {[
            { label: 'Artist', field: 'artist_id', roles: ['artist'] },
            { label: 'Concept Designer', field: 'designer_id', roles: ['designer'] },
            { label: 'Weave Technician', field: 'weave_technician_id', roles: ['weave_technician'] },
            { label: 'Colourway', field: 'colourway_id', roles: ['colourway', 'designer'] },
          ].map(({ label, field, roles }) => {
            const options = allPersonnel.filter(p => roles.includes(p.role));
            const selected = options.find(p => p.id === form[field]);
            return (
              <div key={field}>
                <label className="label">{label}</label>
                {isViewMode
                  ? <input className="input bg-slate-50 text-slate-500 cursor-default" readOnly value={selected?.name || '—'} />
                  : <select
                      className="input"
                      value={form[field] ?? ''}
                      onChange={e => set(field, e.target.value ? parseInt(e.target.value) : null)}
                    >
                      <option value="">— Select —</option>
                      {options.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                    </select>
                }
              </div>
            );
          })}
        </div>
      </div>

      {/* Section B – Fabric Parameters */}
      <div className="card">
        <h3 className="font-semibold text-slate-700 mb-4">B. Fabric Parameters</h3>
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
          <div className="grid grid-cols-4 gap-3">
            <div>
              <label className="label">Reed</label>
              <Num value={form.reed} onChange={v => set('reed', v)} placeholder="e.g. 80" readOnly={isViewMode} />
            </div>
            <div>
              <label className="label">Ends Per Dent</label>
              <Num value={form.ends_per_dent} onChange={v => set('ends_per_dent', v)} placeholder="e.g. 2" readOnly={isViewMode} />
            </div>
            <div>
              <label className="label">Warp Wastage %</label>
              <Num value={form.warp_wastage_pct} onChange={v => set('warp_wastage_pct', v)} readOnly={isViewMode} />
            </div>
            <div>
              <label className="label">Weft Wastage (cms)</label>
              <Num value={form.weft_wastage_cms} onChange={v => set('weft_wastage_cms', v)} readOnly={isViewMode} />
            </div>
          </div>
          {isVelvet && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="label">Pile Yarn Wastage (gms)</label>
                <Num value={form.pile_yarn_wastage_gms} onChange={v => set('pile_yarn_wastage_gms', v)} readOnly={isViewMode} placeholder="e.g. 120" />
              </div>
              <div>
                <label className="label">PHY WT (gms/mtr)</label>
                <Num value={form.phy_wt} onChange={v => set('phy_wt', v)} readOnly={isViewMode} placeholder="e.g. 480" />
                <p className="text-xs text-slate-400 mt-0.5">Physically measured fabric weight</p>
              </div>
            </div>
          )}
          <div className="grid grid-cols-4 gap-3">
            <div>
              <label className="label text-slate-400">Final PPC (auto)</label>
              <input
                type="text" readOnly
                className="input font-mono text-sm bg-slate-50 text-slate-500 cursor-default"
                value={calc.finalPpc > 0 ? calc.finalPpc.toFixed(2) : '—'}
              />
            </div>
            <div />
            <div>
              <label className="label text-slate-400">Reed Width (auto)</label>
              <Num value={fabricWidthCms > 0 ? fabricWidthCms.toFixed(2) : ''} readOnly />
            </div>
            <div>
              <label className="label text-slate-400">Finished Width (auto)</label>
              <Num value={calc.finishedWidthCms.toFixed(2)} readOnly />
            </div>
          </div>
        </div>
      </div>

      {/* Section C – Design Size */}
      <div className="card">
        <h3 className="font-semibold text-slate-700 mb-4">C. Design Size (Repeat)</h3>
        {!isVelvet ? (
          /* Jacquard: existing fields */
          <div className="grid grid-cols-5 gap-4">
            <div>
              <label className="label">Hooks per Repeat</label>
              <Num value={form.size_width} onChange={v => set('size_width', v)} placeholder="e.g. 2640" readOnly={isViewMode} />
            </div>
            <div>
              <label className="label">Horizontal Repeat (cms)</label>
              <Num value={form.horizontal_repeat_cms} onChange={v => set('horizontal_repeat_cms', v)} readOnly={isViewMode} />
            </div>
            <div>
              <label className="label text-slate-400">Calculated Vertical Repeat (auto)</label>
              <input type="text" readOnly className="input font-mono text-sm bg-slate-50 text-slate-500 cursor-default"
                value={calc.calculatedHeightCms > 0 ? calc.calculatedHeightCms.toFixed(2) : '—'} />
            </div>
            <div>
              <label className="label">Vertical Repeat (cm)</label>
              <Num value={form.actual_height_cms} onChange={v => set('actual_height_cms', v)} placeholder="e.g. 33" readOnly={isViewMode} />
            </div>
            <div>
              <label className="label text-slate-400">Crimp % (auto)</label>
              <Num value={calc.crimpPct.toFixed(2)} readOnly />
            </div>
          </div>
        ) : (
          /* Velvet: picks-based */
          <div className="grid grid-cols-5 gap-4">
            <div>
              <label className="label">Hooks per Repeat</label>
              <Num value={form.size_width} onChange={v => set('size_width', v)} placeholder="e.g. 2640" readOnly={isViewMode} />
            </div>
            <div>
              <label className="label">Horizontal Repeat (cms)</label>
              <Num value={form.horizontal_repeat_cms} onChange={v => set('horizontal_repeat_cms', v)} readOnly={isViewMode} />
            </div>
            <div>
              <label className="label text-slate-400">Calculated Vertical Repeat (auto)</label>
              <input type="text" readOnly className="input font-mono text-sm bg-slate-50 text-slate-500 cursor-default"
                value={calc.calculatedHeightCms > 0 ? calc.calculatedHeightCms.toFixed(2) : '—'} />
              <p className="text-xs text-slate-400 mt-0.5">Total Weft Picks / Woven PPC</p>
            </div>
            <div>
              <label className="label">Vertical Repeat (cm)</label>
              <Num value={form.actual_height_cms} onChange={v => set('actual_height_cms', v)} placeholder="e.g. 33" readOnly={isViewMode} />
            </div>
            <div>
              <label className="label text-slate-400">Crimp % (auto)</label>
              <Num value={calc.crimpPct.toFixed(2)} readOnly />
              <p className="text-xs text-slate-400 mt-0.5">(Calc−Actual) / Actual</p>
            </div>
          </div>
        )}
      </div>

      {/* Section D – Warp Yarn Lines */}
      <div className="card">
        <h3 className="font-semibold text-slate-700 mb-4">D. Warp Yarn Lines</h3>
        <div className="pb-64">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50">
                <th className="table-th w-8 text-center">#</th>
                {isVelvet && <th className="table-th w-20">Type</th>}
                <th className="table-th">Yarn (from master)</th>
                <th className="table-th w-28 text-right">Denier</th>
                <th className="table-th w-32 text-right">Total Ends</th>
                <th className="table-th w-36 text-right">Yarn Wt (g/m)</th>
                <th className="table-th w-36 text-right">Costing Wt (g/m)</th>
                {!isViewMode && <th className="table-th w-8"></th>}
              </tr>
            </thead>
            <tbody>
              {warpYarns.length === 0 ? (
                <tr><td colSpan={isViewMode ? 6 : 7} className="table-td text-center text-slate-400 py-6">No warp yarns added.</td></tr>
              ) : warpYarns.map((y, i) => {
                const r = calc.warpYarnResults[i] || {};
                const groundCount = warpYarns.filter(w => w.yarn_type === 'ground').length;
                const pileCount   = warpYarns.filter(w => w.yarn_type === 'pile').length;
                const isFirstGround = y.yarn_type === 'ground' && warpYarns.findIndex(w => w.yarn_type === 'ground') === i;
                const isFirstPile   = y.yarn_type === 'pile'   && warpYarns.findIndex(w => w.yarn_type === 'pile')   === i;
                const canRemove = isVelvet
                  ? !(isFirstGround && groundCount === 1) && !(isFirstPile && pileCount === 1)
                  : true;
                return (
                  <tr key={y.tempId || i} className="border-t border-slate-100">
                    <td className="px-2 py-1.5 text-center text-slate-400 text-xs">{i + 1}</td>
                    {isVelvet && (
                      <td className="px-2 py-1.5">
                        <span className={`inline-flex px-2 py-0.5 rounded text-xs font-semibold ${
                          y.yarn_type === 'pile' ? 'bg-amber-100 text-amber-700' : 'bg-blue-100 text-blue-700'
                        }`}>
                          {y.yarn_type === 'pile' ? 'Pile' : 'Ground'}
                        </span>
                      </td>
                    )}
                    <td className="px-2 py-1.5">
                      {isViewMode
                        ? <><span className="text-xs font-mono text-slate-500">{y.sap_code || ''}</span><span className="text-sm text-slate-700 block">{y.quality || '—'}</span></>
                        : <YarnCombobox
                            yarns={allYarns}
                            value={y.yarn_id}
                            onChange={yarn => setWarpYarns(ys => ys.map((yy, idx) => idx === i ? { ...yy, yarn_id: yarn.id, quality: yarn.yarn_name, sap_code: yarn.sap_code } : yy))}
                            placeholder="Search yarn master…"
                          />
                      }
                      {!isViewMode && y.yarn_id && <p className="text-xs text-slate-400 mt-0.5 px-1 font-mono">{y.sap_code}</p>}
                    </td>
                    <td className="px-2 py-1.5"><Num value={y.denier} onChange={v => setWarp(i, 'denier', v)} readOnly={isViewMode} /></td>
                    <td className="px-2 py-1.5"><Num value={y.total_ends} onChange={v => setWarp(i, 'total_ends', v)} step="1" readOnly={isViewMode} /></td>
                    {isVelvet && y.yarn_type === 'pile' && pileCount >= 2
                      ? <td className="px-2 py-1.5"><Num value={y.fabric_weight_gms} onChange={v => setWarp(i, 'fabric_weight_gms', v)} readOnly={isViewMode} /></td>
                      : <CalcCell value={r.fabricWeightGms} />
                    }
                    {isVelvet && y.yarn_type === 'pile'
                      ? (() => {
                          const autoCalcCostingWt = (parseFloat(y.fabric_weight_gms) || 0) +
                            (pileCountTotal > 0 ? pileYarnWastageGms / pileCountTotal : 0);
                          const effectiveCostingWt = y.costing_weight_override != null
                            ? y.costing_weight_override
                            : autoCalcCostingWt;
                          if (pileCount >= 2 && !isViewMode) {
                            return (
                              <td className="px-2 py-1.5">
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
                                <p className="text-xs text-slate-300 mt-0.5 text-right">
                                  {`Fab Wt + ${(pileYarnWastageGms / pileCount).toFixed(1)} gms`}
                                </p>
                              </td>
                            );
                          }
                          return (
                            <td className="px-2 py-1.5 text-right bg-slate-50">
                              <span className="font-mono text-xs text-slate-400">
                                {effectiveCostingWt.toFixed(2)}
                              </span>
                              <p className="text-xs text-slate-300 mt-0.5">
                                {`Fab Wt + ${pileCount === 1 ? pileYarnWastageGms.toFixed(1) : (pileYarnWastageGms / pileCount).toFixed(1)} gms`}
                              </p>
                            </td>
                          );
                        })()
                      : <CalcCell value={r.costingWeightGms} />
                    }
                    {!isViewMode && (
                      <td className="px-2 py-1.5 text-center">
                        {canRemove
                          ? <button type="button"
                              onClick={() => setWarpYarns(ys => ys.filter((_, idx) => idx !== i))}
                              className="text-red-400 hover:text-red-600 font-bold text-lg leading-none">×</button>
                          : <span className="text-slate-200 font-bold text-lg leading-none select-none">×</span>
                        }
                      </td>
                    )}
                  </tr>
                );
              })}
              {warpYarns.length > 0 && (
                <tr className="border-t-2 border-slate-300 bg-slate-50 text-xs font-semibold">
                  <td colSpan={isVelvet ? 5 : 3} className="px-2 py-1.5 text-slate-600">Total Warp</td>
                  {!isVelvet && <td className="px-2 py-1.5 text-right font-mono text-slate-700">{totalAllEnds}</td>}
                  <CalcCell value={calc.totalWarpFabricWeight} />
                  <CalcCell value={form.fabric_type === 'velvet' ? effectiveTotalWarpCostingWt : calc.totalWarpCostingWeight} />
                  {!isViewMode && <td></td>}
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {!isViewMode && !isVelvet && (
          <button type="button"
            onClick={() => setWarpYarns(ys => [...ys, { yarn_id: null, yarn_type: 'ground', quality: '', sap_code: '', denier: 0, total_ends: 0, fabric_weight_gms: 0, tempId: Date.now() + Math.random() }])}
            className="mt-3 text-teal-600 hover:text-teal-700 text-sm font-medium">＋ Add Warp Yarn</button>
        )}
        {!isViewMode && isVelvet && (
          <div style={{ display: 'flex', gap: '8px', marginTop: '12px' }}>
            <button
              type="button"
              onClick={() => setWarpYarns(ys => [...ys, { yarn_id: null, yarn_type: 'ground', quality: '', sap_code: '', denier: 0, total_ends: 0, fabric_weight_gms: 0, tempId: Date.now() + Math.random() }])}
              style={{ padding: '6px 14px', border: '1px solid #3B82F6', borderRadius: '6px', color: '#3B82F6', background: 'white', cursor: 'pointer', fontSize: '13px', fontWeight: 500 }}
            >+ Add Ground Yarn</button>
            <button
              type="button"
              onClick={() => setWarpYarns(ys => [...ys, { yarn_id: null, yarn_type: 'pile', quality: '', sap_code: '', denier: 0, total_ends: 0, fabric_weight_gms: 0, costing_weight_override: null, tempId: Date.now() + Math.random() }])}
              style={{ padding: '6px 14px', border: '1px solid #F59E0B', borderRadius: '6px', color: '#B45309', background: 'white', cursor: 'pointer', fontSize: '13px', fontWeight: 500 }}
            >+ Add Pile Yarn</button>
          </div>
        )}
        {isVelvet && (
          <p className="mt-3 text-xs text-slate-400 italic">
            Ground Fabric Wt: (Ends × Denier × 1.08) / 9000 &nbsp;·&nbsp;
            {warpYarns.filter(w => w.yarn_type === 'pile').length === 1
              ? ' Single pile Fabric Wt: PHY WT − Ground − Weft (auto)'
              : ' Multiple pile Fabric Wt: manual entry per row'
            }
          </p>
        )}
      </div>

      {/* Section E – Weft Yarns */}
      <div className="card">
        <h3 className="font-semibold text-slate-700 mb-4">E. Weft Yarn Lines</h3>
        <div className="pb-64">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50">
                <th className="table-th w-8 text-center">#</th>
                <th className="table-th">Yarn (from master)</th>
                <th className="table-th w-24 text-right">Denier</th>
                <th className="table-th w-28 text-right">PPC per Col</th>
                <th className="table-th w-28 text-right">Total Picks</th>
                <th className="table-th w-20 text-center">Cramming</th>
                <th className="table-th w-36 text-right">Yarn Wt (g/m)</th>
                <th className="table-th w-36 text-right">Costing Wt (g/m)</th>
                {!isViewMode && <th className="table-th w-8"></th>}
              </tr>
            </thead>
            <tbody>
              {weftYarns.length === 0 ? (
                <tr><td colSpan={isViewMode ? 8 : 9} className="table-td text-center text-slate-400 py-6">No weft yarns added.</td></tr>
              ) : weftYarns.map((y, i) => {
                const r = calc.weftYarnResults[i] || {};
                return (
                  <tr key={y.id ?? y.tempId ?? i} className="border-t border-slate-100">
                    <td className="px-2 py-1.5 text-center text-slate-400 text-xs">{i + 1}</td>
                    <td className="px-2 py-1.5">
                      {isViewMode
                        ? <><span className="text-xs font-mono text-slate-500">{y.sap_code || ''}</span><span className="text-sm text-slate-700 block">{y.quality || '—'}</span></>
                        : <YarnCombobox
                            yarns={allYarns}
                            value={y.yarn_id}
                            onChange={yarn => setWeftYarns(ys => ys.map((yy, idx) => idx === i ? { ...yy, yarn_id: yarn.id, quality: yarn.yarn_name, sap_code: yarn.sap_code } : yy))}
                            placeholder="Search yarn master…"
                          />
                      }
                      {!isViewMode && y.yarn_id && <p className="text-xs text-slate-400 mt-0.5 px-1 font-mono">{y.sap_code}</p>}
                    </td>
                    <td className="px-2 py-1.5"><Num value={y.denier} onChange={v => setWeft(i, 'denier', v)} readOnly={isViewMode} /></td>
                    <CalcCell value={r.ppcPerCol} />
                    <td className="px-2 py-1.5"><Num value={y.total_picks} onChange={v => setWeft(i, 'total_picks', v)} step="1" readOnly={isViewMode} /></td>
                    <td className="px-2 py-1.5 text-center">
                      {isViewMode
                        ? <span className={`text-xs font-medium ${y.cramming ? 'text-amber-600' : 'text-slate-400'}`}>{y.cramming ? 'Yes' : 'No'}</span>
                        : <button
                            type="button"
                            onClick={() => setWeftYarns(ys => ys.map((yy, idx) => idx === i ? { ...yy, cramming: !yy.cramming } : yy))}
                            className={`px-2 py-0.5 text-xs rounded font-medium ${y.cramming ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-500'}`}
                          >{y.cramming ? 'Yes' : 'No'}</button>
                      }
                    </td>
                    <CalcCell value={r.fabricWeightGms} />
                    <CalcCell value={r.costingWeightGms} />
                    {!isViewMode && (
                      <td className="px-2 py-1.5 text-center">
                        <button type="button" onClick={() => setWeftYarns(ys => ys.filter((_, idx) => idx !== i))} className="text-red-400 hover:text-red-600 font-bold text-lg leading-none">×</button>
                      </td>
                    )}
                  </tr>
                );
              })}
              {weftYarns.length > 0 && (
                <tr className="border-t-2 border-slate-300 bg-slate-50 text-xs font-semibold">
                  <td colSpan={4} className="px-2 py-1.5 text-slate-600">Total Pics / Total Weft</td>
                  <td className="px-2 py-1.5 text-right font-mono text-slate-700">{totalAllPicks}</td>
                  <td></td>
                  <CalcCell value={calc.totalWeftFabricWeight} />
                  <CalcCell value={calc.totalWeftCostingWeight} />
                  {!isViewMode && <td></td>}
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {!isViewMode && <button type="button" onClick={() => setWeftYarns(ys => [...ys, { tempId: Date.now() + Math.random(), yarn_id: null, quality: '', denier: 0, ppc_per_col: 0, total_picks: 0, cramming: false }])} className="mt-3 text-teal-600 hover:text-teal-700 text-sm font-medium">＋ Add Weft Yarn</button>}
      </div>

      {/* Section F – Finishing Processes */}
      <div className="card">
        <h3 className="font-semibold text-slate-700 mb-4">F. Finishing Processes</h3>
        <div className="pb-48">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50">
                <th className="table-th">Finishing Process (from master)</th>
                <th className="table-th w-36 text-right">Cost (₹)</th>
                <th className="table-th w-8"></th>
              </tr>
            </thead>
            <tbody>
              {finishingLines.length === 0 ? (
                <tr><td colSpan={isViewMode ? 2 : 3} className="table-td text-center text-slate-400 py-6">No finishing processes.</td></tr>
              ) : finishingLines.map((line, i) => {
                const fp = finishingsMap[line.finishing_process_id];
                const displayCost = line.cost_override != null ? line.cost_override : (fp?.cost ?? 0);
                return (
                  <tr key={i} className="border-t border-slate-100">
                    <td className="px-2 py-1.5">
                      {isViewMode
                        ? <span className="text-sm text-slate-700">{fp?.process_name || '—'}</span>
                        : <FinishingCombobox
                            finishings={allFinishings.filter(f => f.id === line.finishing_process_id || !finishingLines.some(l => l.finishing_process_id === f.id))}
                            value={line.finishing_process_id}
                            onChange={fp => setFinishingLines(ls => ls.map((l, idx) => idx === i ? { ...l, finishing_process_id: fp.id, cost_override: null } : l))}
                          />
                      }
                    </td>
                    <td className="px-2 py-1.5">
                      <input
                        type="number" step="0.01"
                        className="input font-mono text-right text-sm"
                        value={displayCost}
                        readOnly={isViewMode}
                        onChange={isViewMode ? undefined : (e => setFin(i, 'cost_override', parseFloat(e.target.value) || 0))}
                      />
                    </td>
                    {!isViewMode && (
                      <td className="px-2 py-1.5 text-center">
                        <button type="button" onClick={() => setFinishingLines(ls => ls.filter((_, idx) => idx !== i))} className="text-red-400 hover:text-red-600 font-bold text-lg leading-none">×</button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!isViewMode && <button type="button" onClick={() => setFinishingLines(ls => [...ls, { finishing_process_id: null, cost_override: null }])} className="mt-3 text-teal-600 hover:text-teal-700 text-sm font-medium">＋ Add Finishing</button>}
      </div>

      {/* Section G – Results */}
      <div className="card bg-gradient-to-br from-slate-50 to-teal-50 border-teal-100">
        <h3 className="font-semibold text-slate-700 mb-4">G. Calculated Results</h3>
        <div className="grid grid-cols-2 gap-8">
          <table className="w-full text-sm">
            <thead>
              <tr>
                <th className="px-3 py-2 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider"></th>
                <th className="px-3 py-2 text-right text-xs font-semibold text-slate-500 uppercase tracking-wider">Yarn Wt</th>
                <th className="px-3 py-2 text-right text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  Costing Wt
                  <span className="ml-1 cursor-help" title="Costing weight is higher than fabric weight — it includes warp wastage and weft wastage to account for yarn used during weaving that doesn't end up in the final fabric">ℹ️</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {[
                ['Total Warp', calc.totalWarpFabricWeight, form.fabric_type === 'velvet' ? effectiveTotalWarpCostingWt : calc.totalWarpCostingWeight],
                ['Total Weft', calc.totalWeftFabricWeight, calc.totalWeftCostingWeight],
              ].map(([label, fab, cost]) => (
                <tr key={label}>
                  <td className="px-3 py-2 text-sm text-slate-600">{label}</td>
                  <td className="px-3 py-2 text-right font-mono text-sm">{fab.toFixed(2)} g/m</td>
                  <td className="px-3 py-2 text-right font-mono text-sm">{cost.toFixed(2)} g/m</td>
                </tr>
              ))}
              <tr className="bg-teal-50 font-bold">
                <td className="px-3 py-2 text-sm text-slate-800">
                  Total Wt/Mtr
                </td>
                <td className="px-3 py-2 text-right font-mono text-sm text-slate-800">{calc.fabricWtPerMtr.toFixed(2)} g/m</td>
                <td className="px-3 py-2 text-right font-mono text-sm text-slate-800">{(form.fabric_type === 'velvet' ? effectiveCostingWtPerMtr : calc.costingWtPerMtr).toFixed(2)} g/m</td>
              </tr>
            </tbody>
          </table>
          <div className="space-y-2">
            {[
              ['Calculated Vertical Repeat', `${calc.calculatedHeightCms.toFixed(2)} cms`],
              ['Crimp %', `${calc.crimpPct.toFixed(2)}%`],
              ['Final PPC', calc.finalPpc.toFixed(2)],
              isVelvet
                ? ['AVG PPC', ((parseFloat(form.woven_ppc) || 0) * 1.5).toFixed(2)]
                : ['Size (repeat)', (form.size_width && calc.totalPics > 0) ? `${form.size_width} × ${calc.totalPics.toFixed(0)}` : '—'],
              ['Finished Width', `${calc.finishedWidthCms.toFixed(2)} cms`],
            ].map(([label, value]) => (
              <div key={label} className="flex justify-between items-center py-1.5 border-b border-slate-100">
                <span className="text-sm text-slate-500">{label}</span>
                <span className="font-mono text-sm font-semibold text-slate-700">{value}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Section H – Fabric Details */}
      {calc.composition.length > 0 && (
        <div className="card">
          <h3 className="font-semibold text-slate-700 mb-4">H. Fabric Details</h3>
          <div className="grid grid-cols-2 gap-8">
            <div className="space-y-5">
              {calc.compositionApproximate && (
                <p className="text-xs text-amber-600">⚠ Some yarns are missing composition data. Results may be approximate.</p>
              )}
              {(isVelvet
                ? [
                    { label: 'Overall Composition', data: calc.composition,       labelClass: 'text-slate-500' },
                    { label: 'Ground Composition',  data: calc.groundComposition || [], labelClass: 'text-blue-600' },
                    { label: 'Pile Composition',    data: calc.pileComposition   || [], labelClass: 'text-amber-600' },
                  ]
                : [
                    { label: 'Composition', data: calc.composition, labelClass: 'text-slate-500' },
                  ]
              ).filter(({ data }) => data.length > 0).map(({ label, data, labelClass }) => (
                <div key={label}>
                  <p className={`text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2 ${labelClass}`}>{label}</p>
                  <div className="space-y-1.5 mb-3">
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
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1">Final GSM</p>
                <p className="font-mono text-2xl font-bold text-slate-800">
                  {(calc.finishedWidthCms > 0)
                    ? Math.ceil(calc.fabricWtPerMtr / (calc.finishedWidthCms / 100))
                    : '—'}
                </p>
                <p className="text-xs text-slate-400 mt-0.5">Fabric WT ÷ (Finished Width ÷ 100)</p>
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-1">Finished Width</p>
                <p className="font-mono text-2xl font-bold text-slate-800">
                  {calc.finishedWidthCms > 0 ? `${Math.round(calc.finishedWidthCms)} cms` : '—'}
                </p>
                <p className="text-xs text-slate-400 mt-0.5">Horizontal Repeat × Total Ends ÷ Size Width</p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
