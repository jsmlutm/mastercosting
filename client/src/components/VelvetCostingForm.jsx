import React, { useEffect, useState, useRef, useCallback } from 'react';
import { useNavigate, useParams, useLocation } from 'react-router-dom';
import toast from 'react-hot-toast';
import { fetchVelvetCosting, createVelvetCosting, updateVelvetCosting, duplicateVelvetCosting } from '../api/velvetCostings.js';
import { fetchVelvetStructure } from '../api/velvetStructures.js';
import { fetchStructure } from '../api/structures.js';
import { fetchYarns } from '../api/yarns.js';
import { fetchFinishings } from '../api/finishings.js';
import { fetchPersonnel } from '../api/personnel.js';
import { fetchFabricTypes } from '../api/fabricTypes.js';
import { calculateVelvetCosting } from '../utils/velvetCostingCalculator.js';
import { FIBRE_BAR_COLOURS } from '../utils/fabricStructureCalculator.js';
import DesignPhotos from './DesignPhotos.jsx';
import { fetchImagesForVelvetCosting, getImageUrl } from '../api/images.js';


const today = new Date().toISOString().slice(0, 10);

const DEFAULTS = {
  jvel_code: '',
  jsml_ref: '',
  width_cms: '',
  date: today,
  notes: '',
  composition: '',
  customer_name: '',
  fabric_type_id: null,
  artist_id: null,
  designer_id: null,
  weave_technician_id: null,
  colourway_id: null,
  horizontal_repeat: '',
  vertical_repeat: '',
  weight_kora_kg: '',
  weight_incl_dye_kg: '',
  picks_per_cm: '',
  dyeing_rate: 210,
  direct_conversion_cost: 250,
  freight_rate_per_kg: 562.50,
  interest_on_loan: 0,
  depreciation: 300,
  twisting_charges: 0,
  rejection_flat: 10,
  designing: 0,
  slow_production: 0,
  ppc_threshold: 32,
  velvet_structure_id: null,
  source: 'manual',
};

const YARN_WASTAGE_DEFAULTS = { Warp: 0.035, Weft: 0.025, Pile: 0.230 };

const EMPTY_YARN = (type) => ({
  yarn_type: type,
  yarn_name: '',
  sap_code: '',
  yarn_id: null,
  weight_kora: '',
  wastage: YARN_WASTAGE_DEFAULTS[type] ?? 0,
  weight_incl_dye: '',
  price_per_kg: '',
  dyeing_cost: 0,
  cost_per_mtr: 0,
  _key: Math.random(),
});

// Yarn combobox with search
function YarnCombobox({ yarns, value, onChange, onPriceSelect, onDyeingCostSelect, placeholder }) {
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

  const handleSelect = (y) => {
    setSearch(y.sap_code);
    setOpen(false);
    onChange(y.sap_code, y.yarn_name, y.id);
    if (onPriceSelect) onPriceSelect(y.cost_per_kg ?? 0);
    if (onDyeingCostSelect) onDyeingCostSelect(y.dyeing_cost ?? 0);
  };

  return (
    <div ref={ref} className="relative">
      <input
        type="text"
        className="input text-sm w-full font-mono"
        placeholder={placeholder || 'Search yarn…'}
        value={search}
        onChange={e => { setSearch(e.target.value); setOpen(true); onChange(e.target.value, '', null); }}
        onFocus={() => search.length >= 2 && setOpen(true)}
      />
      {open && filtered.length > 0 && (
        <div className="absolute z-50 bg-white border border-slate-200 rounded-lg shadow-lg mt-1 w-72 max-h-52 overflow-y-auto">
          {filtered.map(y => (
            <button key={y.id} type="button"
              className="w-full text-left px-3 py-2 text-sm hover:bg-teal-50 flex flex-col"
              onMouseDown={() => handleSelect(y)}>
              <span className="font-mono font-semibold text-teal-700 truncate">{y.sap_code}</span>
              <span className="text-xs text-slate-500">{y.yarn_name}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Num({ value, onChange, readOnly, placeholder, step, min }) {
  return (
    <input
      type="number"
      step={step ?? 'any'}
      min={min ?? 0}
      className={`input font-mono text-sm ${readOnly ? 'bg-slate-50 text-slate-500 cursor-default' : ''}`}
      value={value}
      onChange={onChange ? e => onChange(e.target.value) : undefined}
      readOnly={readOnly}
      placeholder={placeholder}
    />
  );
}

const INR = (n) => n != null ? `₹${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '—';

export default function VelvetCostingForm() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const isEdit = !!id;
  const isViewMode = location.pathname.endsWith(`/${id}`) && !location.pathname.endsWith('/edit');

  const [form, setForm] = useState(DEFAULTS);
  const [yarns, setYarns] = useState([]);
  const [allPersonnel, setAllPersonnel] = useState([]);
  const [allFabricTypes, setAllFabricTypes] = useState([]);
  const [warpYarns, setWarpYarns] = useState([EMPTY_YARN('Warp')]);
  const [weftYarns, setWeftYarns] = useState([EMPTY_YARN('Weft')]);
  const [pileYarns, setPileYarns] = useState([EMPTY_YARN('Pile')]);
  const [finishingLines, setFinishingLines] = useState([]);
  const [allFinishings, setAllFinishings] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [structureWarnings, setStructureWarnings] = useState([]);
  const [derivedCompositions, setDerivedCompositions] = useState(null); // { overall, ground, pile }
  const [designImages, setDesignImages] = useState([]);

  const structureId = new URLSearchParams(location.search).get('structure_id');
  const sourceType = new URLSearchParams(location.search).get('source_type') || 'velvet';

  useEffect(() => {
    fetchYarns().then(setYarns).catch(() => {});
    fetchFinishings().then(setAllFinishings).catch(() => {});
    fetchPersonnel().then(setAllPersonnel).catch(() => {});
    fetchFabricTypes().then(types => {
      setAllFabricTypes(types);
      const velvetType = types.find(t => t.name?.toLowerCase() === 'velvet');
      if (velvetType) setForm(f => ({ ...f, fabric_type_id: f.fabric_type_id ?? velvetType.id }));
    }).catch(() => {});
  }, []);

  // Load existing costing
  useEffect(() => {
    if (!isEdit) return;
    setLoading(true);
    fetchImagesForVelvetCosting(id).then(setDesignImages).catch(() => {});
    fetchVelvetCosting(id).then(c => {
      const { yarn_lines = [], finishing_lines = [], ...rest } = c;
      setForm({ ...DEFAULTS, ...rest });
      setFinishingLines(finishing_lines.map(f => ({ finishing_process_id: f.finishing_process_id, cost_override: f.cost_override ?? null })));
      const mapLine = l => ({
        ...l,
        sap_code: l.yarn_sap_code || l.sap_code || '',
        wastage: l.wastage ?? YARN_WASTAGE_DEFAULTS[l.yarn_type] ?? 0,
        dyeing_cost: l.dyeing_cost ?? 0,
        _key: Math.random(),
      });
      setWarpYarns(yarn_lines.filter(l => l.yarn_type === 'Warp').map(mapLine));
      setWeftYarns(yarn_lines.filter(l => l.yarn_type === 'Weft').map(mapLine));
      setPileYarns(yarn_lines.filter(l => l.yarn_type === 'Pile').map(mapLine));
    }).catch(() => toast.error('Failed to load costing')).finally(() => setLoading(false));
  }, [id, isEdit]);

  // Pre-fill from structure (velvet or fabric source)
  useEffect(() => {
    if (!structureId || isEdit) return;
    setLoading(true);
    const fetchFn = sourceType === 'fabric' ? fetchStructure : fetchVelvetStructure;
    fetchFn(structureId).then(s => {
      const warns = [];
      // Parse composition_json → "60% Viscose, 40% Polyester"
      let compositionText = '';
      try {
        const compJson = s.composition_json ? JSON.parse(s.composition_json) : [];
        compositionText = compJson.map(c => `${c.pct}% ${c.fibre}`).join(', ');
      } catch (_) {}
      // Parse three-level compositions from velvet structure
      try {
        const overall = s.composition_json ? JSON.parse(s.composition_json) : [];
        const ground = s.ground_composition_json ? JSON.parse(s.ground_composition_json) : [];
        const pile = s.pile_composition_json ? JSON.parse(s.pile_composition_json) : [];
        if (overall.length || ground.length || pile.length) {
          setDerivedCompositions({ overall, ground, pile });
        }
      } catch (_) {}

      setForm(f => ({
        ...f,
        jvel_code: s.jsml_code || '',
        jsml_ref: s.jsml_code || '',
        width_cms: s.finished_width_cms ? Math.round(s.finished_width_cms) : '',
        weight_kora_kg: s.fabric_wt_per_mtr ? String(Math.round(s.fabric_wt_per_mtr)) : '',
        weight_incl_dye_kg: s.costing_wt_per_mtr ? String(Math.round(s.costing_wt_per_mtr)) : '',
        picks_per_cm: s.final_ppc ? parseFloat(s.final_ppc).toFixed(2) : '',
        velvet_structure_id: sourceType === 'velvet' ? s.id : null,
        source: sourceType === 'velvet' ? 'velvet_structure' : 'fabric_structure',
        composition: compositionText || f.composition,
        artist_id: s.artist_id ?? f.artist_id,
        designer_id: s.designer_id ?? f.designer_id,
        weave_technician_id: s.weave_technician_id ?? f.weave_technician_id,
        colourway_id: s.colourway_id ?? f.colourway_id,
        horizontal_repeat: s.horizontal_repeat_cms != null ? String(s.horizontal_repeat_cms) : f.horizontal_repeat,
        vertical_repeat: s.vertical_repeat_cms != null ? String(s.vertical_repeat_cms) : f.vertical_repeat,
        customer_name: s.customer_name ?? f.customer_name,
        notes: s.remarks ?? f.notes,
      }));

      // Both fabric and velvet structure JOINs return sap_code, cost_per_kg
      // Fabric structures use yarn_id; velvet structures use resolved_yarn_id
      const makeRow = (y, yarnType) => {
        const resolvedId = y.yarn_id ?? y.resolved_yarn_id ?? null;
        const name = y.yarn_name || y.quality || '';
        if (!resolvedId && name) warns.push(`Yarn '${name}' not found in yarn master — price set to ₹0, please update`);
        return {
          yarn_type: yarnType,
          yarn_name: name,
          sap_code: y.sap_code || '',
          yarn_id: resolvedId,
          weight_kora: y.fabric_weight_gms ? (y.fabric_weight_gms / 1000).toFixed(3) : '',
          wastage: YARN_WASTAGE_DEFAULTS[yarnType] ?? 0,
          weight_incl_dye: y.costing_weight_gms ? (y.costing_weight_gms / 1000).toFixed(3) : '',
          price_per_kg: y.cost_per_kg ?? 0,
          cost_per_mtr: 0,
          _key: Math.random(),
        };
      };

      const newWarp = [];
      const newPile = [];
      (s.warp_yarns || []).forEach(y => {
        const row = makeRow(y, y.yarn_type === 'pile' ? 'Pile' : 'Warp');
        if (y.yarn_type === 'pile') newPile.push(row);
        else newWarp.push(row);
      });
      const newWeft = (s.weft_yarns || []).map(y => makeRow(y, 'Weft'));

      if (newWarp.length) setWarpYarns(newWarp);
      if (newWeft.length) setWeftYarns(newWeft);
      if (newPile.length) setPileYarns(newPile);
      if (s.finishing_lines?.length) {
        setFinishingLines(s.finishing_lines.map(f => ({ finishing_process_id: f.finishing_process_id, cost_override: f.cost_override ?? null })));
      }
      setStructureWarnings(warns);
    }).catch(() => toast.error('Failed to load structure')).finally(() => setLoading(false));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [structureId]);

  const set = (field, val) => setForm(f => ({ ...f, [field]: val }));

  const updateYarnLine = (setter, idx, field, val) => {
    setter(lines => lines.map((l, i) => i === idx ? { ...l, [field]: val } : l));
  };

  const updateYarnName = (setter, idx, sapCode, yarnName, yarnId) => {
    setter(lines => lines.map((l, i) => i === idx ? { ...l, sap_code: sapCode, yarn_name: yarnName, yarn_id: yarnId } : l));
  };

  const updateYarnPrice = (setter, idx, price) => {
    setter(lines => lines.map((l, i) => i === idx ? { ...l, price_per_kg: price } : l));
  };

  const removeYarn = (setter, idx) => {
    setter(lines => lines.filter((_, i) => i !== idx));
  };

  // Live calculation — weight_incl_dye = weight_kora + wastage (per line)
  const toInclDye = l => (parseFloat(l.weight_kora) || 0) + (parseFloat(l.wastage) || 0);

  const allYarnLines = [
    ...warpYarns.map(l => ({ ...l, weight_incl_dye: toInclDye(l), price_per_kg: parseFloat(l.price_per_kg) || 0, dyeing_cost: parseFloat(l.dyeing_cost) || 0 })),
    ...weftYarns.map(l => ({ ...l, weight_incl_dye: toInclDye(l), price_per_kg: parseFloat(l.price_per_kg) || 0, dyeing_cost: parseFloat(l.dyeing_cost) || 0 })),
    ...pileYarns.map(l => ({ ...l, weight_incl_dye: toInclDye(l), price_per_kg: parseFloat(l.price_per_kg) || 0, dyeing_cost: parseFloat(l.dyeing_cost) || 0 })),
  ];

  const finishingsMap = Object.fromEntries(allFinishings.map(f => [f.id, f]));
  const enrichedFinishingLines = finishingLines.map(line => ({
    ...line,
    cost: line.cost_override ?? finishingsMap[line.finishing_process_id]?.cost ?? 0,
  }));

  const calcForm = {
    ...form,
    weight_kora_kg: parseFloat(form.weight_kora_kg) || 0,
    weight_incl_dye_kg: parseFloat(form.weight_incl_dye_kg) || 0,
    picks_per_cm: parseFloat(form.picks_per_cm) || 0,
    dyeing_rate: parseFloat(form.dyeing_rate) || 0,
    direct_conversion_cost: parseFloat(form.direct_conversion_cost) || 0,
    freight_rate_per_kg: parseFloat(form.freight_rate_per_kg) || 0,
    interest_on_loan: parseFloat(form.interest_on_loan) || 0,
    depreciation: parseFloat(form.depreciation) || 0,
    twisting_charges: parseFloat(form.twisting_charges) || 0,
    rejection_flat: parseFloat(form.rejection_flat) || 0,
    designing: parseFloat(form.designing) || 0,
    slow_production: parseFloat(form.slow_production) || 0,
    ppc_threshold: parseFloat(form.ppc_threshold) ?? 32,
  };

  const calc = calculateVelvetCosting(calcForm, allYarnLines, enrichedFinishingLines);

  const buildPayload = () => {
    const allLines = [
      ...warpYarns.map(l => ({ ...l, yarn_type: 'Warp' })),
      ...weftYarns.map(l => ({ ...l, yarn_type: 'Weft' })),
      ...pileYarns.map(l => ({ ...l, yarn_type: 'Pile' })),
    ].map(({ _key, ...l }) => {
      const kora = parseFloat(l.weight_kora) || 0;
      const wastage = parseFloat(l.wastage) || 0;
      return {
        ...l,
        weight_kora: kora,
        wastage,
        weight_incl_dye: kora + wastage,
        price_per_kg: parseFloat(l.price_per_kg) || 0,
        cost_per_mtr: parseFloat(l.cost_per_mtr) || 0,
      };
    });

    return {
      ...calcForm,
      yarn_lines: allLines,
      finishing_lines: finishingLines.filter(l => l.finishing_process_id),
      raw_material_cost: calc.rawMaterialCost,
      freight_calculated: calc.freightCalculated,
      total_cost_cif: calc.totalCostCIF,
      total_cost_fob: calc.totalCostFOB,
      fabric_structure_id: sourceType === 'fabric' && structureId ? parseInt(structureId) : null,
    };
  };

  const handleSave = async () => {
    if (!form.jvel_code?.trim()) return toast.error('JVEL Code is required');
    setSaving(true);
    try {
      const payload = buildPayload();
      let saved;
      if (isEdit) {
        saved = await updateVelvetCosting(id, payload);
        toast.success('Costing updated');
      } else {
        saved = await createVelvetCosting(payload);
        toast.success('Costing created');
      }
      navigate(`/velvet-costings/${saved.id}`);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSaving(false);
    }
  };

  const handleDuplicate = async () => {
    if (!isEdit) return;
    try {
      const dup = await duplicateVelvetCosting(id);
      toast.success('Duplicated');
      navigate(`/velvet-costings/${dup.id}/edit`);
    } catch (e) { toast.error(e.message); }
  };

  const yarnGroupSubtotal = (lines) =>
    lines.reduce((sum, l) => {
      const incl = (parseFloat(l.weight_kora) || 0) + (parseFloat(l.wastage) || 0);
      const price = parseFloat(l.price_per_kg) || 0;
      const dyeing = parseFloat(l.dyeing_cost) || 0;
      return sum + incl * (price + dyeing);
    }, 0);

  const renderYarnGroup = (label, lines, setter, colour) => {
    const subtotal = yarnGroupSubtotal(lines);
    const headerColours = {
      Warp: 'bg-blue-50 text-blue-800 border-blue-200',
      Weft: 'bg-green-50 text-green-800 border-green-200',
      Pile: 'bg-amber-50 text-amber-800 border-amber-200',
    };
    const btnColours = {
      Warp: 'text-blue-600 hover:text-blue-800',
      Weft: 'text-green-600 hover:text-green-800',
      Pile: 'text-amber-600 hover:text-amber-800',
    };
    return (
      <div className="mb-4">
        <div className={`px-3 py-1.5 rounded-t-lg border text-xs font-bold uppercase tracking-wider ${headerColours[colour]}`}>
          {label} Yarns
        </div>
        <div className="border border-t-0 border-slate-200 rounded-b-lg overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50">
              <tr>
                <th className="table-th text-left w-56">Yarn</th>
                <th className="table-th text-right w-28">Kora (kg/m)</th>
                <th className="table-th text-right w-24">Wastage (kg/m)</th>
                <th className="table-th text-right w-24 text-slate-400">Incl.Dye (kg/m)</th>
                <th className="table-th text-right w-28">Price ₹/kg</th>
                <th className="table-th text-right w-28">Dyeing ₹/kg</th>
                <th className="table-th text-right w-28">Cost ₹/m</th>
                {!isViewMode && <th className="table-th w-8"></th>}
              </tr>
            </thead>
            <tbody>
              {lines.map((line, idx) => {
                const kora = parseFloat(line.weight_kora) || 0;
                const lineWastage = parseFloat(line.wastage) || 0;
                const inclDye = kora + lineWastage;
                const price = parseFloat(line.price_per_kg) || 0;
                const dyeingCost = parseFloat(line.dyeing_cost) || 0;
                const costMtr = inclDye * (price + dyeingCost);
                const effectivePrice = price + dyeingCost;
                return (
                  <tr key={line._key ?? idx} className="border-t border-slate-100">
                    <td className="table-td">
                      {isViewMode ? (
                        <div>
                          <span className="font-mono font-semibold text-teal-700">{line.sap_code || line.yarn_name || '—'}</span>
                          {line.yarn_name && line.sap_code && (
                            <p className="text-xs text-slate-400 mt-0.5 truncate">{line.yarn_name}</p>
                          )}
                        </div>
                      ) : (
                        <div>
                          <YarnCombobox
                            yarns={yarns}
                            value={line.sap_code}
                            onChange={(sapCode, yarnName, yid) => updateYarnName(setter, idx, sapCode, yarnName, yid)}
                            onPriceSelect={(p) => updateYarnPrice(setter, idx, p)}
                            onDyeingCostSelect={(dc) => updateYarnLine(setter, idx, 'dyeing_cost', dc)}
                            placeholder="Search yarn…"
                          />
                          {line.yarn_name && (
                            <p className="text-xs text-slate-400 mt-0.5 px-1 truncate" title={line.yarn_name}>{line.yarn_name}</p>
                          )}
                          {line.price_per_kg_snapshot != null && line.master_price_per_kg != null && Math.abs(line.master_price_per_kg - line.price_per_kg_snapshot) > 0.01 && (
                            <p className={`text-xs font-semibold mt-0.5 px-1 ${line.master_price_per_kg > line.price_per_kg_snapshot ? 'text-red-500' : 'text-green-600'}`}>
                              master: ₹{line.master_price_per_kg}/kg {line.master_price_per_kg > line.price_per_kg_snapshot ? '↑' : '↓'}
                            </p>
                          )}
                        </div>
                      )}
                    </td>
                    <td className="table-td">
                      {isViewMode ? <span className="font-mono">{kora.toFixed(3)}</span> : (
                        <Num value={line.weight_kora} onChange={v => updateYarnLine(setter, idx, 'weight_kora', v)} placeholder="0.000" step="0.001" />
                      )}
                    </td>
                    <td className="table-td">
                      {isViewMode ? <span className="font-mono">{lineWastage.toFixed(3)}</span> : (
                        <Num value={line.wastage} onChange={v => updateYarnLine(setter, idx, 'wastage', v)} placeholder="0.000" step="0.001" />
                      )}
                    </td>
                    <td className="table-td text-right bg-slate-50">
                      <span className="font-mono text-slate-500">{inclDye.toFixed(3)}</span>
                    </td>
                    <td className="table-td">
                      {isViewMode ? <span className="font-mono">₹{line.price_per_kg || 0}</span> : (
                        <Num value={line.price_per_kg} onChange={v => updateYarnLine(setter, idx, 'price_per_kg', v)} placeholder="0" />
                      )}
                    </td>
                    <td className="table-td">
                      {isViewMode ? <span className="font-mono">₹{line.dyeing_cost || 0}</span> : (
                        <div>
                          <Num value={line.dyeing_cost} onChange={v => updateYarnLine(setter, idx, 'dyeing_cost', v)} placeholder="0" />
                          {(price > 0 || dyeingCost > 0) && <p className="text-xs text-slate-400 mt-0.5">= ₹{effectivePrice.toFixed(0)}/kg eff.</p>}
                        </div>
                      )}
                    </td>
                    <td className="table-td text-right font-mono font-semibold text-slate-700 bg-slate-50">
                      ₹{costMtr.toFixed(2)}
                    </td>
                    {!isViewMode && (
                      <td className="table-td">
                        <button type="button" onClick={() => removeYarn(setter, idx)} className="text-red-400 hover:text-red-600 text-base leading-none">×</button>
                      </td>
                    )}
                  </tr>
                );
              })}
              <tr className="border-t border-slate-200 bg-slate-50">
                <td colSpan={isViewMode ? 6 : 7} className="table-td text-right text-xs text-slate-500 font-semibold">
                  {label} Subtotal
                </td>
                <td className="table-td text-right font-mono font-semibold text-slate-800">
                  ₹{subtotal.toFixed(2)}
                </td>
                {!isViewMode && <td />}
              </tr>
            </tbody>
          </table>
          {!isViewMode && (
            <div className="p-2 border-t border-slate-100">
              <button type="button" onClick={() => setter(l => [...l, EMPTY_YARN(colour)])}
                className={`text-xs font-semibold ${btnColours[colour]}`}>
                ＋ Add {colour}
              </button>
            </div>
          )}
        </div>
      </div>
    );
  };

  if (loading) return <div className="text-slate-400 text-sm p-8">Loading…</div>;

  const title = isViewMode ? form.jvel_code || 'Velvet Costing'
    : isEdit ? `Edit — ${form.jvel_code || 'Velvet Costing'}`
    : 'New Velvet Costing';

  return (
    <div className="max-w-5xl space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-800">{title}</h2>
          <p className="text-sm text-slate-500">
            <span className="inline-flex px-2 py-0.5 rounded text-xs font-semibold bg-amber-100 text-amber-700 mr-2">VELVET</span>
            Velvet Fabric Costing
          </p>
        </div>
        <div className="flex gap-2">
          <button onClick={() => navigate('/velvet-costings')} className="btn-secondary text-sm">← Back</button>
          {isViewMode && isEdit && (
            <button onClick={() => window.print()} className="btn-secondary text-sm">🖨 Print</button>
          )}
          {isViewMode && isEdit && (
            <button onClick={() => navigate(`/velvet-costings/${id}/edit`)} className="btn-secondary text-sm">Edit</button>
          )}
          {isEdit && !isViewMode && (
            <button onClick={handleDuplicate} className="btn-secondary text-sm">Duplicate</button>
          )}
        </div>
      </div>

      {structureWarnings.length > 0 && (
        <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4 space-y-1">
          {structureWarnings.map((w, i) => (
            <p key={i} className="text-sm text-yellow-800">⚠️ {w}</p>
          ))}
        </div>
      )}

      {/* ── PRINT SHEET ── */}
      {isViewMode && (
        <div id="print-sheet" className="print-only" style={{ fontFamily: 'Arial, sans-serif', fontSize: '9pt', color: '#1e293b' }}>

          {/* Header */}
          <div style={{ borderBottom: '2px solid #1e293b', paddingBottom: '6px', marginBottom: '8px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <div>
              <div style={{ fontSize: '13pt', fontWeight: 'bold', letterSpacing: '-0.3px' }}>JSML Velvet Costing Sheet</div>
              <div style={{ fontSize: '8pt', color: '#64748b', marginTop: '1px' }}>Confidential — Internal Use Only</div>
            </div>
            <div style={{ textAlign: 'right', fontSize: '8pt', color: '#64748b' }}>
              {new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}
            </div>
          </div>

          {/* Fabric info bar */}
          <div style={{ marginBottom: '8px', padding: '6px 8px', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '3px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: '4px 12px', marginBottom: '6px' }}>
              {[
                ['JVEL Code', form.jvel_code],
                ['JSML Ref', form.jsml_ref || '—'],
                ['Width (cms)', form.width_cms || '—'],
                ['Fabric Wt (g/m)', form.weight_kora_kg || '—'],
                ['Costing Wt (g/m)', form.weight_incl_dye_kg || '—'],
                ['Picks / cm', form.picks_per_cm || '—'],
                ...(form.horizontal_repeat ? [['H. Repeat (cm)', form.horizontal_repeat]] : []),
                ...(form.vertical_repeat ? [['V. Repeat (cm)', form.vertical_repeat]] : []),
                ...(form.date ? [['Date', form.date]] : []),
              ].map(([lbl, val]) => (
                <div key={lbl}>
                  <div style={{ fontSize: '7pt', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.3px' }}>{lbl}</div>
                  <div style={{ fontWeight: '600', fontFamily: 'monospace' }}>{val}</div>
                </div>
              ))}
            </div>
            <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '5px', display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px 12px' }}>
              <div>
                <div style={{ fontSize: '7pt', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.3px' }}>Composition</div>
                <div style={{ fontSize: '8pt' }}>{form.composition || '—'}</div>
              </div>
              <div>
                <div style={{ fontSize: '7pt', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.3px' }}>Customer Reference</div>
                <div style={{ fontSize: '8pt', fontWeight: '600' }}>{form.customer_name || '—'}</div>
              </div>
            </div>
            {(() => {
              const people = [
                ['Artist', allPersonnel.find(p => p.id === form.artist_id)?.name],
                ['Concept Designer', allPersonnel.find(p => p.id === form.designer_id)?.name],
                ['Weave Technician', allPersonnel.find(p => p.id === form.weave_technician_id)?.name],
                ['Colourway', allPersonnel.find(p => p.id === form.colourway_id)?.name],
              ].filter(([, v]) => v);
              if (!people.length) return null;
              return (
                <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '5px', marginTop: '5px', display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '4px 12px' }}>
                  {people.map(([lbl, val]) => (
                    <div key={lbl}>
                      <div style={{ fontSize: '7pt', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.3px' }}>{lbl}</div>
                      <div style={{ fontSize: '8pt', fontWeight: '600' }}>{val}</div>
                    </div>
                  ))}
                </div>
              );
            })()}
            {form.notes && (
              <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '5px', marginTop: '5px' }}>
                <div style={{ fontSize: '7pt', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.3px' }}>Notes</div>
                <div style={{ fontSize: '8pt' }}>{form.notes}</div>
              </div>
            )}
          </div>

          {/* Yarn lines — grouped by type */}
          {(() => {
            const groups = [
              { label: 'Warp', lines: warpYarns, accent: '#3b82f6' },
              { label: 'Weft', lines: weftYarns, accent: '#22c55e' },
              { label: 'Pile', lines: pileYarns, accent: '#f59e0b' },
            ];
            return (
              <div style={{ marginBottom: '7px' }}>
                <div style={{ fontWeight: '600', fontSize: '9pt', marginBottom: '3px', borderLeft: '3px solid #d97706', paddingLeft: '5px' }}>A. Yarn Costing Details</div>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '8pt' }}>
                  <thead>
                    <tr style={{ background: '#f1f5f9' }}>
                      {['Type', 'Yarn', 'Kora (kg/m)', 'Wastage (kg/m)', 'Incl.Dye (kg/m)', 'Price ₹/kg', 'Dyeing ₹/kg', 'Cost ₹/m'].map(h => (
                        <th key={h} style={{ border: '1px solid #e2e8f0', padding: '3px 5px', textAlign: ['Kora (kg/m)', 'Wastage (kg/m)', 'Incl.Dye (kg/m)', 'Price ₹/kg', 'Dyeing ₹/kg', 'Cost ₹/m'].includes(h) ? 'right' : 'left', fontWeight: '600', fontSize: '7.5pt' }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {groups.flatMap(({ label, lines, accent }) =>
                      lines.filter(l => l.yarn_name || l.sap_code).map((line, i) => {
                        const kora = parseFloat(line.weight_kora) || 0;
                        const wastage = parseFloat(line.wastage) || 0;
                        const inclDye = kora + wastage;
                        const price = parseFloat(line.price_per_kg) || 0;
                        const dyeing = parseFloat(line.dyeing_cost) || 0;
                        const costMtr = inclDye * (price + dyeing);
                        return (
                          <tr key={`${label}-${i}`} style={{ background: i % 2 === 0 ? '#fff' : '#f8fafc' }}>
                            <td style={{ border: '1px solid #e2e8f0', padding: '2px 5px', fontWeight: '700', fontSize: '7.5pt', color: accent, textAlign: 'center', whiteSpace: 'nowrap' }}>{label}</td>
                            <td style={{ border: '1px solid #e2e8f0', padding: '2px 5px' }}>
                              <span style={{ fontFamily: 'monospace', color: '#0f766e' }}>{line.sap_code || ''}</span>
                              {line.yarn_name && line.sap_code && <span style={{ color: '#94a3b8', marginLeft: '4px', fontSize: '7pt' }}>{line.yarn_name}</span>}
                              {!line.sap_code && line.yarn_name}
                            </td>
                            <td style={{ border: '1px solid #e2e8f0', padding: '2px 5px', textAlign: 'right', fontFamily: 'monospace' }}>{kora.toFixed(3)}</td>
                            <td style={{ border: '1px solid #e2e8f0', padding: '2px 5px', textAlign: 'right', fontFamily: 'monospace' }}>{wastage.toFixed(3)}</td>
                            <td style={{ border: '1px solid #e2e8f0', padding: '2px 5px', textAlign: 'right', fontFamily: 'monospace' }}>{inclDye.toFixed(3)}</td>
                            <td style={{ border: '1px solid #e2e8f0', padding: '2px 5px', textAlign: 'right', fontFamily: 'monospace' }}>₹{price}</td>
                            <td style={{ border: '1px solid #e2e8f0', padding: '2px 5px', textAlign: 'right', fontFamily: 'monospace' }}>₹{dyeing}</td>
                            <td style={{ border: '1px solid #e2e8f0', padding: '2px 5px', textAlign: 'right', fontFamily: 'monospace' }}>₹{costMtr.toFixed(2)}</td>
                          </tr>
                        );
                      })
                    )}
                    <tr style={{ background: '#fef9c3' }}>
                      <td colSpan={7} style={{ border: '1px solid #e2e8f0', padding: '3px 5px', fontWeight: '700', textAlign: 'right', fontSize: '7.5pt' }}>Total Raw Material Cost</td>
                      <td style={{ border: '1px solid #e2e8f0', padding: '3px 5px', textAlign: 'right', fontFamily: 'monospace', fontWeight: '700' }}>₹{calc.rawMaterialCost.toFixed(2)}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            );
          })()}

          {/* Finishing Processes */}
          <div style={{ marginBottom: '7px' }}>
            <div style={{ fontWeight: '600', fontSize: '9pt', marginBottom: '3px', borderLeft: '3px solid #d97706', paddingLeft: '5px' }}>B. Finishing Processes</div>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '8pt' }}>
              <thead>
                <tr style={{ background: '#f1f5f9' }}>
                  <th style={{ border: '1px solid #e2e8f0', padding: '3px 5px', textAlign: 'left', fontWeight: '600', fontSize: '7.5pt' }}>Process</th>
                  <th style={{ border: '1px solid #e2e8f0', padding: '3px 5px', textAlign: 'right', fontWeight: '600', fontSize: '7.5pt' }}>Cost (₹/m)</th>
                </tr>
              </thead>
              <tbody>
                {finishingLines.filter(l => l.finishing_process_id).length === 0
                  ? <tr><td colSpan={2} style={{ border: '1px solid #e2e8f0', padding: '4px 5px', color: '#94a3b8', textAlign: 'center' }}>None</td></tr>
                  : finishingLines.filter(l => l.finishing_process_id).map((line, i) => {
                      const fp = finishingsMap[line.finishing_process_id];
                      const cost = line.cost_override ?? fp?.cost ?? 0;
                      return (
                        <tr key={i} style={{ background: i % 2 === 0 ? '#fff' : '#f8fafc' }}>
                          <td style={{ border: '1px solid #e2e8f0', padding: '2px 5px' }}>{fp?.process_name || '—'}</td>
                          <td style={{ border: '1px solid #e2e8f0', padding: '2px 5px', textAlign: 'right', fontFamily: 'monospace' }}>₹{Number(cost).toFixed(2)}</td>
                        </tr>
                      );
                    })
                }
              </tbody>
            </table>
          </div>

          {/* Summary */}
          <div style={{ marginBottom: '7px' }}>
            <div style={{ fontWeight: '600', fontSize: '9pt', marginBottom: '3px', borderLeft: '3px solid #d97706', paddingLeft: '5px' }}>C. Costing Summary</div>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '8pt' }}>
              <thead>
                <tr style={{ background: '#f1f5f9' }}>
                  <th style={{ border: '1px solid #e2e8f0', padding: '3px 5px', textAlign: 'left', fontWeight: '600', fontSize: '7.5pt' }}>Component</th>
                  <th style={{ border: '1px solid #e2e8f0', padding: '3px 5px', textAlign: 'right', fontWeight: '600', fontSize: '7.5pt' }}>Amount (₹/m)</th>
                </tr>
              </thead>
              <tbody>
                {[
                  ['Raw Material', calc.rawMaterialCost, false],
                  ['Direct Conversion', calcForm.direct_conversion_cost, false],
                  ['Picks per cm Surcharge', calc.picksPerCmCost, false],
                  ['Freight', calc.freightCalculated, false],
                  ['Depreciation', calcForm.depreciation, false],
                  ['Finishing Processes', calc.totalFinishingCost, false],
                  ['Twisting Charges', calcForm.twisting_charges, false],
                  ['Interest on T/Loan', calcForm.interest_on_loan, false],
                  ['Rejections', calcForm.rejection_flat, false],
                  ['Designing', calcForm.designing, false],
                  ['Slow Production', calcForm.slow_production, false],
                  ['Total Cost CIF', calc.totalCostCIF, true],
                  ['Total Cost FOB', calc.totalCostFOB, true],
                ].map(([lbl, val, bold], i) => (
                  <tr key={lbl} style={{ background: bold ? '#fef3c7' : (i % 2 === 0 ? '#fff' : '#f8fafc') }}>
                    <td style={{ border: '1px solid #e2e8f0', padding: bold ? '4px 5px' : '2px 5px', fontWeight: bold ? '700' : '400' }}>{lbl}</td>
                    <td style={{ border: '1px solid #e2e8f0', padding: bold ? '4px 5px' : '2px 5px', textAlign: 'right', fontFamily: 'monospace', fontWeight: bold ? '700' : '400' }}>₹{Number(val).toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div style={{ marginTop: '4px', fontSize: '7pt', color: '#64748b' }}>FOB = CIF − Freight only (depreciation is not subtracted for velvet)</div>
          </div>

          {/* Design Photos */}
          {designImages.length > 0 && (
            <div style={{ marginTop: '10px', pageBreakInside: 'avoid' }}>
              <div style={{ fontSize: '8pt', fontWeight: '600', color: '#64748b', marginBottom: '6px', borderBottom: '1px solid #e2e8f0', paddingBottom: '3px' }}>
                Design Photos ({designImages.length})
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {designImages.map(img => (
                  <div key={img.id} style={{ width: '120px' }}>
                    <img
                      src={getImageUrl(img.filename)}
                      alt={img.caption || img.original_name}
                      style={{ width: '120px', height: '90px', objectFit: 'cover', borderRadius: '3px', border: '1px solid #e2e8f0' }}
                    />
                    {img.caption && (
                      <div style={{ fontSize: '7pt', color: '#64748b', marginTop: '2px', textAlign: 'center' }}>{img.caption}</div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

        </div>
      )}
      {/* ── END PRINT SHEET ── */}

      {/* Design Photos — inherited from linked structure, shown read-only */}
      {isEdit && (
        <DesignPhotos
          fetchFn={() => fetchImagesForVelvetCosting(id)}
          uploadParams={null}
          readOnly
        />
      )}

      {/* Section A — Fabric Information */}
      <div className="card">
        <h3 className="font-semibold text-slate-700 mb-4">A. Fabric Information</h3>
        <div className="grid grid-cols-6 gap-4">
          <div>
            <label className="label">Type of Fabric</label>
            <input className="input bg-slate-50 text-slate-500 cursor-default" readOnly value="Velvet" />
          </div>
          <div className="col-span-2">
            <label className="label">JVEL Code <span className="text-red-400">*</span></label>
            <input className="input font-mono" value={form.jvel_code} onChange={e => set('jvel_code', e.target.value)}
              placeholder="e.g. JVEL 986/1" readOnly={isViewMode} />
          </div>
          <div className="col-span-2">
            <label className="label">JSML Ref</label>
            <input className="input" value={form.jsml_ref || ''} onChange={e => set('jsml_ref', e.target.value)}
              placeholder="e.g. JSML REF.VELJAP856B" readOnly={isViewMode} />
          </div>
          <div>
            <label className="label">Width (cms) <span className="text-red-400">*</span></label>
            <Num value={form.width_cms} onChange={v => set('width_cms', v)} placeholder="e.g. 140" readOnly={isViewMode} />
          </div>
          <div>
            <label className="label">Fabric Weight (g/m) <span className="text-red-400">*</span></label>
            <Num value={form.weight_kora_kg} onChange={v => set('weight_kora_kg', v)} placeholder="e.g. 731" step="1" readOnly={isViewMode} />
          </div>
          <div>
            <label className="label">Costing Weight (g/m)</label>
            <Num value={form.weight_incl_dye_kg} onChange={v => set('weight_incl_dye_kg', v)} placeholder="e.g. 850" step="1" readOnly={isViewMode} />
          </div>
          <div>
            <label className="label">Picks per Cm <span className="text-red-400">*</span></label>
            <Num value={form.picks_per_cm} onChange={v => set('picks_per_cm', v)} placeholder="e.g. 9.00" step="0.01" readOnly={isViewMode} />
            <p className="text-xs text-slate-400 mt-0.5">Also charged as ₹/mtr loom complexity cost.</p>
          </div>
          <div>
            <label className="label">Horizontal Repeat<br />(in cm)</label>
            <input className="input font-mono" type="text" value={form.horizontal_repeat ?? ''}
              onChange={e => set('horizontal_repeat', e.target.value)} placeholder="e.g. 12.5 or N/A" readOnly={isViewMode} />
          </div>
          <div>
            <label className="label">Vertical Repeat<br />(in cm)</label>
            <input className="input font-mono" type="text" value={form.vertical_repeat ?? ''}
              onChange={e => set('vertical_repeat', e.target.value)} placeholder="e.g. 24 or N/A" readOnly={isViewMode} />
          </div>
          <div>
            <label className="label">Date</label>
            <input type="date" className="input" value={form.date || ''} onChange={e => set('date', e.target.value)} readOnly={isViewMode} />
          </div>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-4">
          <div>
            <label className="label">Composition</label>
            <textarea className="input w-full resize-y" rows={2}
              value={form.composition || ''} onChange={e => set('composition', e.target.value)}
              placeholder="e.g. 60% Viscose, 40% Polyester" readOnly={isViewMode} />
            {(() => {
              const pcts = (form.composition || '').match(/(\d+(?:\.\d+)?)\s*%/g);
              if (!pcts || pcts.length === 0) return null;
              const total = pcts.reduce((sum, p) => sum + parseFloat(p), 0);
              const ok = Math.abs(total - 100) < 0.01;
              return <p className={`text-xs mt-1 ${ok ? 'text-green-600' : 'text-red-500'}`}>{ok ? `✓ Total: 100%` : `✗ Total: ${total.toFixed(1)}% (must equal 100%)`}</p>;
            })()}
            {derivedCompositions && (
              <div className="mt-3 space-y-3 border-t border-slate-100 pt-3">
                {[
                  { label: 'Overall Composition', data: derivedCompositions.overall, labelClass: 'text-slate-500' },
                  { label: 'Ground Composition', data: derivedCompositions.ground, labelClass: 'text-blue-600' },
                  { label: 'Pile Composition', data: derivedCompositions.pile, labelClass: 'text-amber-600' },
                ].map(({ label, data, labelClass }) => data && data.length > 0 && (
                  <div key={label}>
                    <p className={`text-xs font-semibold uppercase tracking-wider mb-1 ${labelClass}`}>{label}</p>
                    <div className="space-y-1 mb-1">
                      {data.map(c => (
                        <div key={c.fibre} className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-slate-700 w-10">{c.pct}%</span>
                          <span className="text-xs text-slate-600">{c.fibre}</span>
                          <div className="flex-1 h-1.5 bg-slate-100 rounded overflow-hidden">
                            <div style={{ width: `${c.pct}%`, backgroundColor: FIBRE_BAR_COLOURS[c.fibre] || '#d1d5db' }} className="h-full" />
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
          <div>
            <label className="label">Customer Name <span className="text-slate-400 font-normal">(reference)</span></label>
            <input className="input" value={form.customer_name || ''} onChange={e => set('customer_name', e.target.value)}
              placeholder="e.g. Arvind Mills" readOnly={isViewMode} />
            <div className="mt-3">
              <label className="label">Notes</label>
              <input className="input" value={form.notes || ''} onChange={e => set('notes', e.target.value)}
                placeholder="Additional notes…" readOnly={isViewMode} />
            </div>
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
              {isViewMode
                ? <input className="input bg-slate-50 text-slate-500 cursor-default" readOnly value={allPersonnel.find(p => p.id === form[field])?.name || '—'} />
                : <select className="input text-sm" value={form[field] || ''} onChange={e => set(field, e.target.value ? parseInt(e.target.value) : null)}>
                    <option value="">— None —</option>
                    {allPersonnel.filter(p => roles.includes(p.role)).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                  </select>
              }
            </div>
          ))}
        </div>
      </div>

      {/* Section B — Yarn Costing Details */}
      <div className="card">
        <h3 className="font-semibold text-slate-700 mb-4">B. Yarn Costing Details</h3>
        {renderYarnGroup('Warp', warpYarns, setWarpYarns, 'Warp')}
        {renderYarnGroup('Weft', weftYarns, setWeftYarns, 'Weft')}
        {renderYarnGroup('Pile', pileYarns, setPileYarns, 'Pile')}

        {/* Weight totals + freight preview */}
        <div className="mt-3 border border-slate-200 rounded-lg overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-100">
              <tr>
                <th className="table-th text-left w-56">Total (all yarns)</th>
                <th className="table-th text-right w-32">Kora (kg/m)</th>
                <th className="table-th text-right w-28">—</th>
                <th className="table-th text-right w-28">Incl.Dye (kg/m)</th>
                <th className="table-th text-right w-32">Freight formula</th>
                <th className="table-th text-right w-32">Freight ₹/m</th>
                {!isViewMode && <th className="table-th w-8"></th>}
              </tr>
            </thead>
            <tbody>
              <tr className="bg-slate-50 font-semibold">
                <td className="table-td text-xs text-slate-500 uppercase tracking-wide">Warp + Weft + Pile</td>
                <td className="table-td text-right font-mono text-slate-700">{calc.totalKoraWt.toFixed(3)}</td>
                <td className="table-td"></td>
                <td className="table-td text-right font-mono text-slate-700">{calc.totalInclDyeWt.toFixed(3)}</td>
                <td className="table-td text-right text-xs text-slate-400 font-normal">{calc.totalKoraWt.toFixed(3)} × 125% × 450</td>
                <td className="table-td text-right font-mono font-bold text-teal-700">{INR(calc.freightCalculated)}</td>
                {!isViewMode && <td className="table-td"></td>}
              </tr>
            </tbody>
          </table>
        </div>

        <div className="mt-3 text-right">
          <span className="text-sm text-slate-500 font-medium mr-3">Total Raw Material:</span>
          <span className="text-lg font-bold text-slate-800">{INR(calc.rawMaterialCost)}</span>
        </div>
      </div>

      {/* Section C — Finishing Processes */}
      <div className="card">
        <h3 className="font-semibold text-slate-700 mb-4">C. Finishing Processes</h3>
        <div className="border border-slate-200 rounded-lg overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200">
                <th className="table-th">Finishing Process</th>
                <th className="table-th text-right w-36">Cost (₹/mtr)</th>
                {!isViewMode && <th className="table-th w-8"></th>}
              </tr>
            </thead>
            <tbody>
              {finishingLines.length === 0 ? (
                <tr><td colSpan={isViewMode ? 2 : 3} className="table-td text-center text-slate-400 py-6">No finishing processes added.</td></tr>
              ) : finishingLines.map((line, i) => {
                const fp = finishingsMap[line.finishing_process_id];
                const cost = line.cost_override ?? fp?.cost ?? 0;
                return (
                  <tr key={i} className={i % 2 === 0 ? 'bg-white' : 'bg-slate-50'}>
                    <td className="table-td">
                      {isViewMode
                        ? <span>{fp?.process_name || '—'}</span>
                        : <select className="input text-sm" value={line.finishing_process_id ?? ''} onChange={e => {
                            const id = e.target.value ? parseInt(e.target.value) : null;
                            setFinishingLines(ls => ls.map((l, idx) => idx === i ? { ...l, finishing_process_id: id, cost_override: null } : l));
                          }}>
                            <option value="">— Select —</option>
                            {allFinishings.map(f => <option key={f.id} value={f.id}>{f.process_name}</option>)}
                          </select>
                      }
                    </td>
                    <td className="table-td text-right">
                      {isViewMode
                        ? <span className="font-mono">₹{Number(cost).toFixed(2)}</span>
                        : <input type="number" step="0.01" className="input text-right font-mono w-full"
                            value={line.cost_override ?? fp?.cost ?? ''}
                            onChange={e => setFinishingLines(ls => ls.map((l, idx) => idx === i ? { ...l, cost_override: parseFloat(e.target.value) || 0 } : l))}
                          />
                      }
                    </td>
                    {!isViewMode && (
                      <td className="table-td text-center">
                        <button type="button" onClick={() => setFinishingLines(ls => ls.filter((_, idx) => idx !== i))} className="text-red-400 hover:text-red-600 font-bold text-lg leading-none">×</button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!isViewMode && (
          <button type="button" onClick={() => setFinishingLines(ls => [...ls, { finishing_process_id: null, cost_override: null }])}
            className="mt-3 text-teal-600 hover:text-teal-700 text-sm font-medium flex items-center gap-1">
            ＋ Add Finishing
          </button>
        )}
        <div className="mt-3 text-right">
          <span className="text-sm text-slate-500 font-medium mr-3">Total Finishing:</span>
          <span className="text-lg font-bold text-slate-800">{INR(calc.totalFinishingCost)}</span>
        </div>
      </div>

      {/* Section D — Other Costs */}
      <div className="card">
        <h3 className="font-semibold text-slate-700 mb-4">D. Other Costs</h3>
        <div className="border border-slate-200 rounded-lg overflow-hidden">
          <table className="w-full text-sm">
            <tbody>
              {[
                ['Direct Conversion Cost', 'direct_conversion_cost'],
                ['Interest on T/Loan', 'interest_on_loan'],
                ['Depreciation', 'depreciation'],
                ['Twisting Charges', 'twisting_charges'],
                ["Rejection's (flat ₹/mtr)", 'rejection_flat'],
                ['Designing', 'designing'],
                ['Slow Production', 'slow_production'],
              ].map(([label, field], i) => (
                <tr key={field} className={i % 2 === 0 ? 'bg-white' : 'bg-slate-50'}>
                  <td className="table-td text-slate-600 font-medium">{label}</td>
                  <td className="table-td w-40">
                    {isViewMode ? (
                      <span className="font-mono">₹{form[field] ?? 0}</span>
                    ) : (
                      <Num value={form[field]} onChange={v => set(field, v)} step="0.01" />
                    )}
                  </td>
                </tr>
              ))}
              <tr className="bg-slate-50">
                <td className="table-td text-slate-600 font-medium">
                  <span>Slow Production Surcharge</span>
                  <span className="text-slate-400 font-normal text-xs ml-2">
                    (PPC &gt; threshold → (PPC − threshold) × 1.5)
                  </span>
                  {!isViewMode && (
                    <span className="ml-3 inline-flex items-center gap-1 text-xs text-slate-500">
                      Threshold:
                      <Num value={form.ppc_threshold} onChange={v => set('ppc_threshold', v)} step="1"
                        className="w-16 text-xs py-0.5 px-1.5 border border-slate-300 rounded font-mono" />
                    </span>
                  )}
                  {isViewMode && (
                    <span className="ml-2 text-xs text-slate-400">(threshold: {form.ppc_threshold ?? 32})</span>
                  )}
                </td>
                <td className="table-td w-40">
                  <span className="font-mono text-slate-500">₹{calc.picksPerCmCost.toFixed(2)}</span>
                </td>
              </tr>
              <tr className="bg-slate-50">
                <td className="table-td text-slate-600 font-medium">Freight Rate per KG</td>
                <td className="table-td w-40">
                  {isViewMode ? (
                    <span className="font-mono">₹{form.freight_rate_per_kg ?? 562.50}</span>
                  ) : (
                    <Num value={form.freight_rate_per_kg} onChange={v => set('freight_rate_per_kg', v)} step="0.01" />
                  )}
                </td>
              </tr>
              <tr className="bg-slate-50">
                <td className="table-td text-slate-600 font-medium">Freight (calculated)</td>
                <td className="table-td w-40">
                  <span className="font-mono text-slate-500">₹{calc.freightCalculated.toFixed(4)} <span className="text-xs">(Kora × Rate)</span></span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Section E — Summary */}
      <div className="card bg-amber-50 border border-amber-200">
        <h3 className="font-semibold text-amber-800 mb-4">E. Costing Summary</h3>
        <div className="border border-amber-200 rounded-lg overflow-hidden">
          <table className="w-full text-sm">
            <tbody>
              {[
                ['Raw Material', calc.rawMaterialCost],
                ['Direct Conversion', calcForm.direct_conversion_cost],
                ['Picks per Cm', calc.picksPerCmCost],
                ['Freight', calc.freightCalculated],
                ['Depreciation', calcForm.depreciation],
                ['Finishing Processes', calc.totalFinishingCost],
                ['Twisting', calcForm.twisting_charges],
                ['Interest', calcForm.interest_on_loan],
                ["Rejection's", calcForm.rejection_flat],
                ['Designing', calcForm.designing],
                ['Slow Production', calcForm.slow_production],
              ].map(([label, val], i) => (
                <tr key={label} className={i % 2 === 0 ? 'bg-white/60' : 'bg-amber-50/60'}>
                  <td className="table-td text-slate-600">{label}</td>
                  <td className="table-td text-right font-mono text-slate-700">₹{Number(val).toFixed(2)}</td>
                </tr>
              ))}
              <tr className="bg-amber-100 border-t-2 border-amber-300">
                <td className="table-td font-bold text-amber-900 text-base">Total Cost CIF</td>
                <td className="table-td text-right font-mono font-bold text-amber-900 text-base">{INR(calc.totalCostCIF)}</td>
              </tr>
              <tr className="bg-amber-200">
                <td className="table-td font-bold text-amber-900 text-base">Total Cost FOB</td>
                <td className="table-td text-right font-mono font-bold text-amber-900 text-base">{INR(calc.totalCostFOB)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="text-xs text-amber-700 mt-2">FOB = CIF − Freight only (depreciation is NOT subtracted for velvet)</p>
      </div>

      {/* Save buttons */}
      {!isViewMode && (
        <div className="flex gap-3 pb-8">
          <button onClick={handleSave} disabled={saving}
            className="px-6 py-2.5 bg-amber-500 hover:bg-amber-600 text-white font-semibold rounded-lg shadow-sm disabled:opacity-50 transition-colors">
            {saving ? 'Saving…' : isEdit ? 'Update Costing' : 'Save Costing'}
          </button>
          <button onClick={() => navigate('/velvet-costings')} className="btn-secondary">Cancel</button>
        </div>
      )}
    </div>
  );
}
