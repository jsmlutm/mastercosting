import React, { useEffect, useState, useCallback, useRef } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { fetchYarns } from '../api/yarns.js';
import { fetchFinishings } from '../api/finishings.js';
import { fetchCosting, createCosting, updateCosting } from '../api/costings.js';
import { fetchSettings } from '../api/settings.js';
import { fetchPersonnel } from '../api/personnel.js';
import { fetchFabricTypes } from '../api/fabricTypes.js';
import { calculateCosting, formatINR } from '../utils/costingCalculator.js';
import DesignPhotos from './DesignPhotos.jsx';
import { fetchImagesForFabricCosting } from '../api/images.js';

const DEFAULTS = {
  design_code: '', design_name: '',
  costing_weight_per_meter: '', fabric_weight_per_meter: '',
  width_cms: '', final_ppc: '',
  horizontal_repeat: '', vertical_repeat: '',
  direct_conversion_cost: 250,
  slow_production_surcharge_pics: 0, slow_production_surcharge_cost: 0,
  freight: 156.60, depreciation: 65, interest_on_loan: 0,
  rejection_pct: 0.03, twisting_surcharge_pct: 0, designing_cost: 0,
  surcharge_per_extra_pic: 1.5,
  express_direct_conversion_cost: 190, express_slow_production_surcharge_cost: 0,
  express_freight: 156.60, express_depreciation: 0, express_surcharge_per_extra_pic: 1.0,
  composition: '',
  customer_name: '',
  artist_id: null,
  designer_id: null,
  weave_technician_id: null,
  colourway_id: null,
  fabric_type_id: null,
  notes: '',
};

const DRAFT_KEY = 'jsml_costing_draft';

// Combobox for yarn/finishing selection
function Combobox({ options, value, onChange, placeholder, getLabel, getValue, getSublabel }) {
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  const selected = options.find(o => getValue(o) === value);
  const filtered = options.filter(o =>
    getLabel(o).toLowerCase().includes(search.toLowerCase()) ||
    (getSublabel && getSublabel(o).toLowerCase().includes(search.toLowerCase()))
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
        value={open ? search : (selected ? getLabel(selected) : '')}
        placeholder={placeholder}
        onFocus={() => { setOpen(true); setSearch(''); }}
        onChange={e => setSearch(e.target.value)}
      />
      {open && (
        <div className="absolute z-50 mt-1 bg-white border border-slate-300 rounded-lg shadow-xl max-h-80 overflow-y-auto min-w-[380px]">
          {filtered.length === 0 ? (
            <div className="px-4 py-3 text-sm text-slate-400">No matches</div>
          ) : filtered.slice(0, 80).map(o => (
            <button
              key={getValue(o)}
              type="button"
              className="w-full text-left px-4 py-2.5 hover:bg-teal-50 border-b border-slate-100 last:border-0 transition-colors"
              onMouseDown={() => { onChange(getValue(o), o); setOpen(false); }}
            >
              <div className="text-sm font-medium text-slate-800">{getLabel(o)}</div>
              {getSublabel && getSublabel(o) && (
                <div className="text-xs text-slate-400 mt-0.5">{getSublabel(o)}</div>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function NumInput({ value, onChange, step = '0.01', className = '' }) {
  return (
    <input
      type="number"
      step={step}
      className={`input font-mono text-right text-sm ${className}`}
      value={value}
      onChange={e => onChange(parseFloat(e.target.value) || 0)}
    />
  );
}

function SummaryRow({ label, regular, express, bold }) {
  const cls = bold ? 'font-bold text-slate-800' : 'text-slate-600';
  return (
    <tr className={bold ? 'bg-teal-50' : ''}>
      <td className={`px-4 py-2 text-sm ${cls}`}>{label}</td>
      <td className={`px-4 py-2 text-sm text-right font-mono ${cls}`}>{formatINR(regular)}</td>
      <td className={`px-4 py-2 text-sm text-right font-mono ${cls}`}>{formatINR(express)}</td>
    </tr>
  );
}

export default function CostingForm() {
  const navigate = useNavigate();
  const { id } = useParams();
  const isEdit = Boolean(id);

  const [costing, setCosting] = useState(DEFAULTS);
  const [yarnLines, setYarnLines] = useState([]);
  const [finishingLines, setFinishingLines] = useState([]);
  const [allYarns, setAllYarns] = useState([]);
  const [allFinishings, setAllFinishings] = useState([]);
  const [allPersonnel, setAllPersonnel] = useState([]);
  const [allFabricTypes, setAllFabricTypes] = useState([]);
  const [duplicateWarning, setDuplicateWarning] = useState(null); // { existingId, design_code, payload }
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const yarnsMap = Object.fromEntries(allYarns.map(y => [y.id, y]));
  const finishingsMap = Object.fromEntries(allFinishings.map(f => [f.id, f]));

  // Load data
  useEffect(() => {
    const loadAll = async () => {
      setLoading(true);
      try {
        const [yarns, fins, masterSettings, personnel, fabricTypes] = await Promise.all([fetchYarns(), fetchFinishings(), fetchSettings(), fetchPersonnel(), fetchFabricTypes()]);
        setAllYarns(yarns);
        setAllFinishings(fins);
        setAllPersonnel(personnel);
        setAllFabricTypes(fabricTypes);

        const masterDefaults = masterSettings ? {
          surcharge_per_extra_pic: masterSettings.surcharge_per_extra_pic,
          express_surcharge_per_extra_pic: masterSettings.express_surcharge_per_extra_pic,
          slow_production_surcharge_pics: masterSettings.slow_production_surcharge_pics,
          depreciation: masterSettings.depreciation,
          express_depreciation: masterSettings.express_depreciation,
          interest_on_loan: masterSettings.interest_on_loan,
        } : {};

        if (isEdit) {
          const c = await fetchCosting(id);
          const { yarn_lines, finishing_lines, ...costData } = c;
          setCosting({ ...costData, ...masterDefaults });
          setYarnLines(yarn_lines || []);
          setFinishingLines(finishing_lines || []);
        } else {
          // Load draft from localStorage
          const draft = localStorage.getItem(DRAFT_KEY);
          if (draft) {
            try {
              const { costing: dc, yarnLines: dy, finishingLines: df } = JSON.parse(draft);
              setCosting({ ...(dc || DEFAULTS), ...masterDefaults });
              setYarnLines(dy || []);
              setFinishingLines(df || []);
            } catch {}
          } else {
            setCosting(c => ({ ...c, ...masterDefaults }));
          }
        }
      } catch (e) {
        toast.error('Failed to load data');
      } finally {
        setLoading(false);
      }
    };
    loadAll();
  }, [id, isEdit]);

  // Auto-save draft every 30 seconds (new costings only)
  useEffect(() => {
    if (isEdit) return;
    const interval = setInterval(() => {
      localStorage.setItem(DRAFT_KEY, JSON.stringify({ costing, yarnLines, finishingLines }));
    }, 30000);
    return () => clearInterval(interval);
  }, [isEdit, costing, yarnLines, finishingLines]);

  // Ctrl+S to save
  useEffect(() => {
    const handler = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault();
        handleSave();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [costing, yarnLines, finishingLines]);

  // Auto-calc surcharge costs: rate × (Final PPC − Surcharge Pics)
  const updateSurcharge = (pics, surcharge) => {
    setCosting(c => {
      const rate = surcharge ?? c.surcharge_per_extra_pic;
      const cost = Math.max(0, rate * ((c.final_ppc || 0) - pics));
      return { ...c, slow_production_surcharge_pics: pics, slow_production_surcharge_cost: cost };
    });
  };
  const updateExpressSurcharge = (pics, surcharge) => {
    setCosting(c => {
      const p = pics ?? c.slow_production_surcharge_pics;
      const s = surcharge ?? c.express_surcharge_per_extra_pic;
      const cost = Math.max(0, s * ((c.final_ppc || 0) - p));
      return { ...c, express_slow_production_surcharge_cost: cost };
    });
  };

  // Recalculate surcharge costs when Final PPC changes
  useEffect(() => {
    if (!costing.slow_production_surcharge_pics) return;
    setCosting(c => ({
      ...c,
      slow_production_surcharge_cost: Math.max(0, c.surcharge_per_extra_pic * ((c.final_ppc || 0) - c.slow_production_surcharge_pics)),
      express_slow_production_surcharge_cost: Math.max(0, c.express_surcharge_per_extra_pic * ((c.final_ppc || 0) - c.slow_production_surcharge_pics)),
    }));
  }, [costing.final_ppc]);

  const set = (k, v) => setCosting(c => ({ ...c, [k]: v }));

  // Yarn lines
  const addYarnLine = () => setYarnLines(l => [...l, { yarn_id: null, gms_per_meter: 0, weight_to_issue_for_dyeing: 0, warp_or_weft: 'Warp' }]);
  const removeYarnLine = (i) => setYarnLines(l => l.filter((_, idx) => idx !== i));
  const setYarnLine = (i, updates) => setYarnLines(l => l.map((line, idx) => idx === i ? { ...line, ...updates } : line));

  // Finishing lines
  const addFinishingLine = () => setFinishingLines(l => [...l, { finishing_process_id: null, cost_override: null }]);
  const removeFinishingLine = (i) => setFinishingLines(l => l.filter((_, idx) => idx !== i));
  const setFinishingLine = (i, updates) => setFinishingLines(l => l.map((line, idx) => idx === i ? { ...line, ...updates } : line));

  // Enrich finishing lines with base costs
  const enrichedFinishingLines = finishingLines.map(line => ({
    ...line,
    cost: finishingsMap[line.finishing_process_id]?.cost ?? 0,
  }));

  const results = calculateCosting(costing, yarnLines, enrichedFinishingLines, yarnsMap);

  const handleSave = async () => {
    if (!costing.design_code?.trim()) return toast.error('Design Code is required');
    if (!costing.costing_weight_per_meter) return toast.error('Costing Weight (g/m) is required');
    if (!costing.fabric_weight_per_meter) return toast.error('Fabric Weight (g/m) is required');
    if (!costing.width_cms) return toast.error('Width (cms) is required');
    if (!costing.final_ppc) return toast.error('Final PPC is required');
    setSaving(true);
    try {
      const payload = {
        ...costing,
        yarn_lines: yarnLines.filter(l => l.yarn_id),
        finishing_lines: finishingLines.filter(l => l.finishing_process_id),
      };
      if (isEdit) {
        await updateCosting(id, payload);
        toast.success('Costing updated');
        navigate(`/costings/${id}`);
      } else {
        const result = await createCosting(payload);
        if (result._duplicate) {
          setDuplicateWarning({ existingId: result.existingId, design_code: result.design_code, payload });
          return;
        }
        localStorage.removeItem(DRAFT_KEY);
        toast.success('Costing saved');
        navigate(`/costings/${result.id}`);
      }
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateExisting = async () => {
    setSaving(true);
    try {
      await updateCosting(duplicateWarning.existingId, duplicateWarning.payload);
      localStorage.removeItem(DRAFT_KEY);
      toast.success('Existing costing updated');
      navigate(`/costings/${duplicateWarning.existingId}`);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSaving(false);
      setDuplicateWarning(null);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-slate-400">Loading...</div>
      </div>
    );
  }

  return (
    <>
    <div className="space-y-6 max-w-6xl pb-12">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-800">{isEdit ? 'Edit Costing' : 'New Costing'}</h2>
          <p className="text-sm text-slate-500 mt-0.5">Press Ctrl+S to save anytime</p>
        </div>
        <div className="flex gap-3">
          <button onClick={() => navigate(-1)} className="btn-secondary">Cancel</button>
          <button onClick={handleSave} disabled={saving} className="btn-primary">
            {saving ? 'Saving...' : isEdit ? 'Update Costing' : 'Save Costing'}
          </button>
        </div>
      </div>

      {/* Design Photos (inherited from linked structure, read-only) */}
      {isEdit && (
        <DesignPhotos
          fetchFn={() => fetchImagesForFabricCosting(id)}
          uploadParams={null}
          readOnly
        />
      )}

      {/* Section A: Fabric Info */}
      <div className="card">
        <h3 className="font-semibold text-slate-700 mb-4">A. Fabric Information</h3>
        <div className="grid grid-cols-6 gap-4">
          <div>
            <label className="label">Type of Fabric</label>
            <select
              className="input text-sm"
              value={costing.fabric_type_id ?? ''}
              onChange={e => {
                const id = e.target.value ? parseInt(e.target.value) : null;
                const ft = allFabricTypes.find(t => t.id === id);
                setCosting(c => ({
                  ...c,
                  fabric_type_id: id,
                  express_direct_conversion_cost: ft ? ft.express_direct_conversion_cost : c.express_direct_conversion_cost,
                }));
              }}
            >
              <option value="">— Select —</option>
              {allFabricTypes.map(ft => <option key={ft.id} value={ft.id}>{ft.name}</option>)}
            </select>
          </div>
          <div className="col-span-2">
            <label className="label">Design Code *</label>
            <input className="input font-mono" value={costing.design_code} onChange={e => set('design_code', e.target.value)} placeholder="e.g. JS-001" />
          </div>
          <div className="col-span-2">
            <label className="label">Design Name</label>
            <input className="input" value={costing.design_name || ''} onChange={e => set('design_name', e.target.value)} />
          </div>
          <div>
            <label className="label">Costing Weight (g/m) *</label>
            <input className="input font-mono" type="number" step="0.01" value={costing.costing_weight_per_meter || ''} onChange={e => set('costing_weight_per_meter', parseFloat(e.target.value) || 0)} />
          </div>
          <div>
            <label className="label">Fabric Weight (g/m) *</label>
            <input className="input font-mono" type="number" step="0.01" value={costing.fabric_weight_per_meter || ''} onChange={e => set('fabric_weight_per_meter', parseFloat(e.target.value) || 0)} />
          </div>
          <div>
            <label className="label">Width (cms) *</label>
            <input className="input font-mono" type="number" step="1" value={costing.width_cms || ''} onChange={e => set('width_cms', Math.round(parseFloat(e.target.value) || 0))} />
          </div>
          <div>
            <label className="label">Final PPC *</label>
            <input className="input font-mono" type="number" step="1" value={costing.final_ppc || ''} onChange={e => set('final_ppc', parseFloat(e.target.value) || 0)} />
          </div>
          <div>
            <label className="label">Horizontal Repeat<br />(in cm)</label>
            <input className="input font-mono" type="text" value={costing.horizontal_repeat ?? ''} onChange={e => {
              const raw = e.target.value;
              if (raw.trim().toUpperCase() === 'N/A' || raw === '') { set('horizontal_repeat', raw); return; }
              const v = parseFloat(raw);
              if (!isNaN(v)) set('horizontal_repeat', Math.round(v * 2) / 2);
              else set('horizontal_repeat', raw);
            }} placeholder="e.g. 12.5 or N/A" />
          </div>
          <div>
            <label className="label">Vertical Repeat<br />(in cm)</label>
            <input className="input font-mono" type="text" value={costing.vertical_repeat ?? ''} onChange={e => {
              const raw = e.target.value;
              if (raw.trim().toUpperCase() === 'N/A' || raw === '') { set('vertical_repeat', raw); return; }
              const v = parseFloat(raw);
              if (!isNaN(v)) set('vertical_repeat', Math.round(v * 2) / 2);
              else set('vertical_repeat', raw);
            }} placeholder="e.g. 24 or N/A" />
          </div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-4">
          <div>
            <label className="label">Composition</label>
            <textarea
              className="input w-full resize-y"
              rows={2}
              value={costing.composition || ''}
              onChange={e => set('composition', e.target.value)}
              placeholder="e.g. 60% Cotton, 40% Polyester"
            />
            {(() => {
              const pcts = (costing.composition || '').match(/(\d+(?:\.\d+)?)\s*%/g);
              if (!pcts || pcts.length === 0) return null;
              const total = pcts.reduce((sum, p) => sum + parseFloat(p), 0);
              const ok = Math.abs(total - 100) < 0.01;
              return (
                <p className={`text-xs mt-1 ${ok ? 'text-green-600' : 'text-red-500'}`}>
                  {ok ? `✓ Total: 100%` : `✗ Total: ${total.toFixed(1)}% (must equal 100%)`}
                </p>
              );
            })()}
          </div>
          <div>
            <label className="label">Customer Name <span className="text-slate-400 font-normal">(reference)</span></label>
            <input
              className="input"
              value={costing.customer_name || ''}
              onChange={e => set('customer_name', e.target.value)}
              placeholder="e.g. Arvind Mills"
            />
          </div>
        </div>
        <div className="mt-4 grid grid-cols-4 gap-4">
          {[
            { label: 'Artist', roles: ['artist'], field: 'artist_id' },
            { label: 'Concept Designer', roles: ['designer'], field: 'designer_id' },
            { label: 'Weave Technician', roles: ['weave_technician'], field: 'weave_technician_id' },
            { label: 'Colourway', roles: ['colourway', 'designer'], field: 'colourway_id' },
          ].map(({ label, roles, field }) => (
            <div key={field}>
              <label className="label">{label}</label>
              <select
                className="input text-sm"
                value={costing[field] || ''}
                onChange={e => set(field, e.target.value ? parseInt(e.target.value) : null)}
              >
                <option value="">— None —</option>
                {allPersonnel.filter(p => roles.includes(p.role)).map(p => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </div>
          ))}
        </div>
      </div>

      {/* Section B: Yarn Lines */}
      <div className="card">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-semibold text-slate-700">B. Yarn Costing Details</h3>
          {/* Check Cell */}
          {costing.costing_weight_per_meter > 0 && (
            <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold ${
              results.checkCellOk ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
            }`}>
              {results.checkCellOk ? '✓ Match' : `✗ Mismatch (${(results.totalGmsPerMeter - costing.costing_weight_per_meter).toFixed(2)}g)`}
              {' '}— Total: {results.totalGmsPerMeter.toFixed(2)}g / Costing: {costing.costing_weight_per_meter}g
            </span>
          )}
        </div>

        <div className="pb-72">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50">
                <th className="table-th w-56">Yarn</th>
                <th className="table-th w-36 text-right">Costing Weight<br />(in gms)</th>
                <th className="table-th w-36 text-right">Wt. for Dyeing<br />(in gms)</th>
                <th className="table-th w-24">Warp/Weft</th>
                <th className="table-th w-28 text-right">Cost/kg</th>
                <th className="table-th w-28 text-right">RM Cost/Mtr</th>
                <th className="table-th w-28 text-right">Dyeing Cost/Mtr</th>
                <th className="table-th w-10"></th>
              </tr>
            </thead>
            <tbody>
              {yarnLines.length === 0 ? (
                <tr>
                  <td colSpan={8} className="table-td text-center text-slate-400 py-6">
                    No yarns added. Click "+ Add Yarn" below.
                  </td>
                </tr>
              ) : yarnLines.map((line, i) => {
                const yarn = yarnsMap[line.yarn_id];
                const rmCost = yarn ? (line.weight_to_issue_for_dyeing * yarn.cost_per_kg) / 1000 : 0;
                const dyeCost = yarn ? (line.weight_to_issue_for_dyeing / 1000) * yarn.dyeing_cost : 0;
                return (
                  <tr key={i} className="border-t border-slate-100">
                    <td className="px-2 py-1.5">
                      <Combobox
                        options={allYarns}
                        value={line.yarn_id}
                        onChange={(v) => setYarnLine(i, { yarn_id: v })}
                        placeholder="Search by SAP code or yarn name..."
                        getLabel={y => y.sap_code}
                        getSublabel={y => y.yarn_name !== y.sap_code ? y.yarn_name : ''}
                        getValue={y => y.id}
                      />
                      {yarn && (
                        <p className="text-xs text-slate-400 mt-1 px-1 truncate" title={yarn.yarn_name}>
                          {yarn.yarn_name}
                        </p>
                      )}
                      {yarn && line.price_per_kg_snapshot != null && Math.abs(yarn.cost_per_kg - line.price_per_kg_snapshot) > 0.01 && (
                        <p className={`text-xs font-semibold mt-0.5 px-1 ${yarn.cost_per_kg > line.price_per_kg_snapshot ? 'text-red-500' : 'text-green-600'}`}>
                          master: ₹{yarn.cost_per_kg}/kg {yarn.cost_per_kg > line.price_per_kg_snapshot ? '↑' : '↓'}
                        </p>
                      )}
                    </td>
                    <td className="px-2 py-1.5">
                      <input
                        type="number" step="1" min="0"
                        className="input font-mono text-right text-sm"
                        value={line.gms_per_meter}
                        onChange={e => {
                          const v = Math.round(parseFloat(e.target.value) || 0);
                          setYarnLine(i, { gms_per_meter: v, weight_to_issue_for_dyeing: v });
                        }}
                      />
                    </td>
                    <td className="px-2 py-1.5">
                      <input
                        type="number" step="1" min="0"
                        className="input font-mono text-right text-sm"
                        value={line.weight_to_issue_for_dyeing}
                        onChange={e => setYarnLine(i, { weight_to_issue_for_dyeing: Math.round(parseFloat(e.target.value) || 0) })}
                      />
                    </td>
                    <td className="px-2 py-1.5">
                      <div className="flex rounded-lg overflow-hidden border border-slate-200">
                        {['Warp', 'Weft'].map(ww => (
                          <button
                            key={ww} type="button"
                            className={`flex-1 py-1.5 text-xs font-medium transition-colors ${
                              line.warp_or_weft === ww
                                ? 'bg-teal-600 text-white'
                                : 'bg-white text-slate-500 hover:bg-slate-50'
                            }`}
                            onClick={() => setYarnLine(i, { warp_or_weft: ww })}
                          >{ww}</button>
                        ))}
                      </div>
                    </td>
                    <td className="px-2 py-1.5 text-right font-mono text-xs">
                      {yarn ? (
                        <>
                          <span className={line.price_per_kg_snapshot != null && Math.abs(yarn.cost_per_kg - line.price_per_kg_snapshot) > 0.01 ? 'text-slate-400 line-through' : 'text-slate-500'}>
                            {formatINR(line.price_per_kg_snapshot ?? yarn.cost_per_kg)}
                          </span>
                          {line.price_per_kg_snapshot != null && Math.abs(yarn.cost_per_kg - line.price_per_kg_snapshot) > 0.01 && (
                            <span className={`block ${yarn.cost_per_kg > line.price_per_kg_snapshot ? 'text-red-500' : 'text-green-600'}`}>
                              {formatINR(yarn.cost_per_kg)}
                            </span>
                          )}
                        </>
                      ) : '—'}
                    </td>
                    <td className="px-2 py-1.5 text-right font-mono text-slate-400 text-xs">
                      {formatINR(rmCost)}
                    </td>
                    <td className="px-2 py-1.5 text-right font-mono text-slate-400 text-xs">
                      {formatINR(dyeCost)}
                    </td>
                    <td className="px-2 py-1.5 text-center">
                      <button
                        type="button"
                        onClick={() => removeYarnLine(i)}
                        className="text-red-400 hover:text-red-600 font-bold text-lg leading-none"
                      >×</button>
                    </td>
                  </tr>
                );
              })}
              {yarnLines.length > 0 && (() => {
                const totalGms = yarnLines.reduce((sum, l) => sum + (parseFloat(l.gms_per_meter) || 0), 0);
                const totalRm = yarnLines.reduce((sum, l) => {
                  const yarn = yarnsMap[l.yarn_id];
                  return sum + (yarn ? (l.weight_to_issue_for_dyeing * yarn.cost_per_kg) / 1000 : 0);
                }, 0);
                const totalDye = yarnLines.reduce((sum, l) => {
                  const yarn = yarnsMap[l.yarn_id];
                  return sum + (yarn ? (l.weight_to_issue_for_dyeing / 1000) * yarn.dyeing_cost : 0);
                }, 0);
                return (
                  <tr className="border-t-2 border-slate-300 bg-slate-50">
                    <td className="px-2 py-1.5 text-xs font-semibold text-slate-600">Total</td>
                    <td className="px-2 py-1.5 text-right font-mono font-semibold text-slate-700 text-xs">{totalGms.toFixed(2)}</td>
                    <td colSpan={3}></td>
                    <td className="px-2 py-1.5 text-right font-mono font-semibold text-slate-700 text-xs">{formatINR(totalRm)}</td>
                    <td className="px-2 py-1.5 text-right font-mono font-semibold text-slate-700 text-xs">{formatINR(totalDye)}</td>
                    <td></td>
                  </tr>
                );
              })()}
            </tbody>
          </table>
        </div>
        <button type="button" onClick={addYarnLine} className="mt-3 text-teal-600 hover:text-teal-700 text-sm font-medium flex items-center gap-1">
          ＋ Add Yarn
        </button>
      </div>

      {/* Section C: Finishing */}
      <div className="card">
        <h3 className="font-semibold text-slate-700 mb-4">C. Finishing Processes</h3>
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-slate-50">
              <th className="table-th">Finishing Process</th>
              <th className="table-th w-36 text-right">Cost (₹)</th>
              <th className="table-th w-10"></th>
            </tr>
          </thead>
          <tbody>
            {finishingLines.length === 0 ? (
              <tr>
                <td colSpan={3} className="table-td text-center text-slate-400 py-6">
                  No finishing processes added.
                </td>
              </tr>
            ) : finishingLines.map((line, i) => {
              const fp = finishingsMap[line.finishing_process_id];
              const displayCost = line.cost_override != null ? line.cost_override : (fp?.cost ?? 0);
              return (
                <tr key={i} className="border-t border-slate-100">
                  <td className="px-2 py-1.5">
                    <Combobox
                      options={allFinishings.filter(f => f.id === line.finishing_process_id || !finishingLines.some(l => l.finishing_process_id === f.id))}
                      value={line.finishing_process_id}
                      onChange={(v, fp) => setFinishingLine(i, {
                        finishing_process_id: v,
                        cost_override: null,
                      })}
                      placeholder="Search finishing..."
                      getLabel={f => `${f.process_name} (₹${(f.cost || 0).toFixed(2)})`}
                      getValue={f => f.id}
                    />
                  </td>
                  <td className="px-2 py-1.5">
                    <input
                      type="number" step="0.01"
                      className="input font-mono text-right text-sm"
                      value={displayCost}
                      onChange={e => setFinishingLine(i, { cost_override: parseFloat(e.target.value) || 0 })}
                    />
                  </td>
                  <td className="px-2 py-1.5 text-center">
                    <button type="button" onClick={() => removeFinishingLine(i)} className="text-red-400 hover:text-red-600 font-bold text-lg">×</button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <button type="button" onClick={addFinishingLine} className="mt-3 text-teal-600 hover:text-teal-700 text-sm font-medium flex items-center gap-1">
          ＋ Add Finishing
        </button>
      </div>

      {/* Section D: Other Costs */}
      <div className="card">
        <h3 className="font-semibold text-slate-700 mb-4">D. Other Costs</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50">
                <th className="table-th">Field</th>
                <th className="table-th text-right w-40">Regular</th>
                <th className="table-th text-right w-40">Express</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-t border-slate-100">
                <td className="table-td text-slate-600">Direct Conversion Cost (₹)</td>
                <td className="table-td"><NumInput value={costing.direct_conversion_cost} onChange={v => set('direct_conversion_cost', v)} /></td>
                <td className="table-td"><NumInput value={costing.express_direct_conversion_cost} onChange={v => set('express_direct_conversion_cost', v)} /></td>
              </tr>
              <tr className="border-t border-slate-100">
                <td className="table-td text-slate-600">Surcharge per Extra Pic (₹) <span className="text-xs text-slate-400">— set in Master Settings</span></td>
                <td className="table-td text-right font-mono text-slate-500 text-xs">{costing.surcharge_per_extra_pic}</td>
                <td className="table-td text-right font-mono text-slate-500 text-xs">{costing.express_surcharge_per_extra_pic}</td>
              </tr>
              <tr className="border-t border-slate-100">
                <td className="table-td text-slate-600">Slow Production Surcharge Pics <span className="text-xs text-slate-400">(Cost = Rate × (Final PPC − Pics)) — set in Master Settings</span></td>
                <td className="table-td text-right font-mono text-slate-500 text-xs" colSpan={2}>{costing.slow_production_surcharge_pics}</td>
              </tr>
              <tr className="border-t border-slate-100">
                <td className="table-td text-slate-600">Slow Production Surcharge Cost (₹)</td>
                <td className="table-td text-right font-mono text-slate-400 text-xs">
                  {formatINR(costing.slow_production_surcharge_cost)}
                </td>
                <td className="table-td text-right font-mono text-slate-400 text-xs">
                  {formatINR(costing.express_slow_production_surcharge_cost)}
                </td>
              </tr>
              <tr className="border-t border-slate-100">
                <td className="table-td text-slate-600">Freight (₹) <span className="text-xs text-slate-400">(Fabric Wt × 450/1000)</span></td>
                <td className="table-td text-right font-mono text-slate-400 text-xs">{formatINR(results.freight)}</td>
                <td className="table-td text-right font-mono text-slate-400 text-xs">{formatINR(results.freight)}</td>
              </tr>
              <tr className="border-t border-slate-100">
                <td className="table-td text-slate-600">Depreciation (₹) <span className="text-xs text-slate-400">— set in Master Settings</span></td>
                <td className="table-td text-right font-mono text-slate-500 text-xs">{costing.depreciation}</td>
                <td className="table-td text-right font-mono text-slate-500 text-xs">{costing.express_depreciation}</td>
              </tr>
              <tr className="border-t border-slate-100">
                <td className="table-td text-slate-600">Interest on T/Loan (₹) <span className="text-xs text-slate-400">— set in Master Settings</span></td>
                <td className="table-td text-right font-mono text-slate-500 text-xs" colSpan={2}>{costing.interest_on_loan}</td>
              </tr>
              <tr className="border-t border-slate-100">
                <td className="table-td text-slate-600">Rejection Cost (₹) <span className="text-xs text-slate-400">(3% of Yarn + Dyeing)</span></td>
                <td className="table-td text-right font-mono text-slate-400 text-xs">{formatINR(results.rejection)}</td>
                <td className="table-td text-right font-mono text-slate-400 text-xs">{formatINR(results.rejection)}</td>
              </tr>
              <tr className="border-t border-slate-100">
                <td className="table-td text-slate-600">Twisting Surcharge %</td>
                <td className="table-td" colSpan={2}>
                  <NumInput value={(costing.twisting_surcharge_pct * 100).toFixed(2)} step="0.1"
                    onChange={v => set('twisting_surcharge_pct', v / 100)} />
                </td>
              </tr>
              <tr className="border-t border-slate-100">
                <td className="table-td text-slate-600">Designing Cost (₹)</td>
                <td className="table-td text-right font-mono text-slate-400 text-xs">{formatINR(0)}</td>
                <td className="table-td text-right font-mono text-slate-400 text-xs">{formatINR(0)}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="mt-4">
          <label className="label">Notes</label>
          <textarea className="input" rows={3} value={costing.notes || ''} onChange={e => set('notes', e.target.value)} />
        </div>
      </div>

      {/* Section E: Summary */}
      <div className="card bg-gradient-to-br from-slate-50 to-teal-50 border-teal-100">
        <h3 className="font-semibold text-slate-700 mb-4">E. Costing Summary</h3>
        <table className="w-full">
          <thead>
            <tr className="bg-white/70 rounded-lg">
              <th className="px-4 py-2 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Component</th>
              <th className="px-4 py-2 text-right text-xs font-semibold text-slate-500 uppercase tracking-wider">Regular</th>
              <th className="px-4 py-2 text-right text-xs font-semibold text-slate-500 uppercase tracking-wider">Express</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            <SummaryRow label="Total Yarn Cost"             regular={results.totalYarnCost}                                    express={results.totalYarnCost} />
            <SummaryRow label="Total Dyeing Cost"           regular={results.totalDyeingCost}                                  express={results.totalDyeingCost} />
            <SummaryRow label="Direct Conversion Cost"      regular={costing.direct_conversion_cost}                           express={costing.express_direct_conversion_cost} />
            <SummaryRow label="Slow Production Surcharge"   regular={costing.slow_production_surcharge_cost}                   express={costing.express_slow_production_surcharge_cost} />
            <SummaryRow label="Freight"                     regular={results.freight}                                          express={results.freight} />
            <SummaryRow label="Depreciation"                regular={costing.depreciation}                                     express={costing.express_depreciation} />
            <SummaryRow label="Interest on T/Loan"          regular={costing.interest_on_loan}                                 express={costing.interest_on_loan} />
            <SummaryRow label="Finishing"                   regular={results.totalFinishingCost}                               express={results.totalFinishingCost} />
            <SummaryRow label="Rejection"                   regular={results.rejection}                                        express={results.rejection} />
            <SummaryRow label="Twisting Surcharge for Yarn" regular={(costing.twisting_surcharge_pct || 0) * results.totalYarnCost} express={(costing.twisting_surcharge_pct || 0) * results.totalYarnCost} />
            <SummaryRow label="Designing"                   regular={costing.designing_cost}                                   express={costing.designing_cost} />
            <SummaryRow label="Total Cost CIF"              regular={results.totalCostCIF}                                     express={results.expressCostCIF} bold />
            <SummaryRow label="Total Cost FOB"              regular={results.totalCostFOB}                                     express={results.expressCostFOB} bold />
          </tbody>
        </table>
      </div>
    </div>

    {/* Duplicate design code warning dialog */}
    {duplicateWarning && (
      <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
        <div className="bg-white rounded-xl shadow-xl max-w-md w-full p-6 space-y-4">
          <div className="flex items-start gap-3">
            <span className="text-amber-500 text-2xl leading-none">⚠</span>
            <div>
              <h3 className="font-semibold text-slate-800">Design code already exists</h3>
              <p className="text-sm text-slate-600 mt-1">
                A costing with design code <span className="font-mono font-semibold text-teal-700">{duplicateWarning.design_code}</span> already exists.
                Do you want to update it instead?
              </p>
            </div>
          </div>
          <div className="flex gap-3 justify-end pt-2">
            <button
              onClick={() => setDuplicateWarning(null)}
              className="btn-secondary text-sm"
            >
              Create Anyway
            </button>
            <button
              onClick={handleUpdateExisting}
              disabled={saving}
              className="btn-primary text-sm"
            >
              {saving ? 'Updating…' : 'Update Existing'}
            </button>
          </div>
          <p className="text-xs text-slate-400">
            "Create Anyway" will close this dialog — change the design code to create a new costing.
          </p>
        </div>
      </div>
    )}
    </>
  );
}
