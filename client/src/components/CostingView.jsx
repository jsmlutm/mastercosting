import React, { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { fetchCosting, deleteCosting, duplicateCosting, fetchCostingVersions, updateCostingPrices } from '../api/costings.js';
import { calculateCosting, formatINR } from '../utils/costingCalculator.js';
import { FIBRE_COLOURS, FIBRE_BAR_COLOURS } from '../utils/fabricStructureCalculator.js';
import DesignPhotos from './DesignPhotos.jsx';
import { fetchImagesForFabricCosting, getImageUrl } from '../api/images.js';

function InfoRow({ label, value }) {
  return (
    <div>
      <p className="text-xs text-slate-400">{label}</p>
      <p className="font-medium text-slate-700 font-mono">{value || '—'}</p>
    </div>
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

export default function CostingView() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [versions, setVersions] = useState([]);
  const [showUpdateDialog, setShowUpdateDialog] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [designImages, setDesignImages] = useState([]);

  useEffect(() => {
    fetchCosting(id)
      .then(c => { setData(c); return fetchCostingVersions(id); })
      .then(setVersions)
      .catch(() => toast.error('Failed to load costing'))
      .finally(() => setLoading(false));
    fetchImagesForFabricCosting(id).then(setDesignImages).catch(() => {});
  }, [id]);

  const handleDelete = async () => {
    if (!window.confirm(`Delete costing "${data.design_code}"? This cannot be undone.`)) return;
    try {
      await deleteCosting(id);
      toast.success('Costing deleted');
      navigate('/');
    } catch (e) {
      toast.error(e.message);
    }
  };

  const handleDuplicate = async () => {
    try {
      const newCosting = await duplicateCosting(id);
      toast.success('Costing duplicated');
      navigate(`/costings/${newCosting.id}/edit`);
    } catch (e) {
      toast.error(e.message);
    }
  };

  const handleUpdatePrices = async () => {
    setUpdating(true);
    try {
      const newVersion = await updateCostingPrices(id);
      toast.success(`Version ${newVersion.version} created with updated prices`);
      navigate(`/costings/${newVersion.id}`);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setUpdating(false);
      setShowUpdateDialog(false);
    }
  };

  if (loading) return <div className="flex items-center justify-center h-64 text-slate-400">Loading...</div>;
  if (!data) return <div className="text-center text-slate-400 py-12">Costing not found</div>;

  // Price change detection: compare snapshot vs current master price
  const priceChanges = (data.yarn_lines || []).filter(l =>
    l.price_per_kg_snapshot != null && l.master_price_per_kg != null &&
    Math.abs(l.master_price_per_kg - l.price_per_kg_snapshot) > 0.01
  );

  const yarnsMap = Object.fromEntries((data.yarn_lines || []).map(l => [l.yarn_id, l]));
  const results = calculateCosting(data, data.yarn_lines || [], data.finishing_lines || [], yarnsMap);

  const totalGms = (data.yarn_lines || []).reduce((s, l) => s + (l.gms_per_meter || 0), 0);
  const checkOk = data.costing_weight_per_meter ? Math.abs(totalGms - data.costing_weight_per_meter) < 0.01 : false;

  // Fabric composition from yarn lines
  const fibreMap = {};
  (data.yarn_lines || []).forEach(line => {
    if (line.composition && line.composition.length > 0) {
      line.composition.forEach(c => {
        fibreMap[c.fibre_type] = (fibreMap[c.fibre_type] || 0) + (line.gms_per_meter || 0) * (c.percentage / 100);
      });
    }
  });
  const totalFibreWeight = Object.values(fibreMap).reduce((s, w) => s + w, 0);
  const fabricComposition = Object.entries(fibreMap)
    .map(([fibre, weight]) => ({
      fibre,
      weight,
      pct: totalFibreWeight > 0 ? Math.round((weight / totalFibreWeight) * 100) : 0,
    }))
    .sort((a, b) => b.pct - a.pct);

  return (
    <div className="space-y-6 max-w-6xl pb-12">
      {/* Header */}
      <div className="flex items-center justify-between no-print">
        <div>
          <div className="flex items-center gap-3">
            <h2 className="text-xl font-bold text-slate-800 font-mono">{data.design_code}</h2>
            {data.version > 1 || versions.length > 1 ? (
              <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-indigo-100 text-indigo-700">
                V{data.version || 1}
              </span>
            ) : null}
            {priceChanges.length > 0 && (
              <span className="px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-700">
                ⚠ {priceChanges.length} yarn price{priceChanges.length > 1 ? 's' : ''} changed
              </span>
            )}
          </div>
          {data.design_name && <p className="text-slate-500 mt-0.5">{data.design_name}</p>}
          {data.updated_at && (
            <p className="text-xs text-slate-400 mt-0.5">
              Updated {new Date(data.updated_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
            </p>
          )}
        </div>
        <div className="flex gap-2">
          {priceChanges.length > 0 && (
            <button onClick={() => setShowUpdateDialog(true)} className="text-sm font-semibold px-3 py-2 rounded-lg bg-amber-100 text-amber-800 hover:bg-amber-200 border border-amber-300 transition-colors">
              ↻ Update Prices
            </button>
          )}
          <button onClick={() => window.print()} className="btn-secondary text-sm">🖨 Print</button>
          <button onClick={handleDuplicate} className="btn-secondary text-sm">⎘ Duplicate</button>
          <button onClick={() => navigate(`/costings/${id}/edit`)} className="btn-primary text-sm">✏ Edit</button>
          <button onClick={handleDelete} className="btn-danger">Delete</button>
        </div>
      </div>

      {/* Design Photos */}
      <DesignPhotos
        fetchFn={() => fetchImagesForFabricCosting(id)}
        uploadParams={null}
        readOnly
      />

      {/* ── PRINT SHEET (hidden on screen, shown only when printing) ── */}
      <div id="print-sheet" className="print-only" style={{ fontFamily: 'Arial, sans-serif', fontSize: '9pt', color: '#1e293b' }}>

        {/* Header */}
        <div style={{ borderBottom: '2px solid #1e293b', paddingBottom: '6px', marginBottom: '8px', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div>
            <div style={{ fontSize: '13pt', fontWeight: 'bold', letterSpacing: '-0.3px' }}>JSML Fabric Costing Sheet</div>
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
              ['Design Code', data.design_code],
              ['Design Name', data.design_name || '—'],
              ['Costing Wt (g/m)', data.costing_weight_per_meter || '—'],
              ['Fabric Wt (g/m)', data.fabric_weight_per_meter || '—'],
              ['Width (cms)', data.width_cms || '—'],
              ['Final PPC', data.final_ppc || '—'],
              ...(data.horizontal_repeat != null ? [['H. Repeat (cm)', data.horizontal_repeat]] : []),
              ...(data.vertical_repeat != null ? [['V. Repeat (cm)', data.vertical_repeat]] : []),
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
              <div style={{ fontSize: '8pt' }}>{data.composition || '—'}</div>
            </div>
            <div>
              <div style={{ fontSize: '7pt', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.3px' }}>Customer Reference</div>
              <div style={{ fontSize: '8pt', fontWeight: '600' }}>{data.customer_name || '—'}</div>
            </div>
          </div>
          {(data.artist_name || data.designer_name || data.weave_technician_name || data.colourway_name) && (
            <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '5px', marginTop: '5px', display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '4px 12px' }}>
              {data.artist_name && (
                <div>
                  <div style={{ fontSize: '7pt', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.3px' }}>Artist</div>
                  <div style={{ fontSize: '8pt', fontWeight: '600' }}>{data.artist_name}</div>
                </div>
              )}
              {data.designer_name && (
                <div>
                  <div style={{ fontSize: '7pt', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.3px' }}>Concept Designer</div>
                  <div style={{ fontSize: '8pt', fontWeight: '600' }}>{data.designer_name}</div>
                </div>
              )}
              {data.weave_technician_name && (
                <div>
                  <div style={{ fontSize: '7pt', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.3px' }}>Weave Technician</div>
                  <div style={{ fontSize: '8pt', fontWeight: '600' }}>{data.weave_technician_name}</div>
                </div>
              )}
              {data.colourway_name && (
                <div>
                  <div style={{ fontSize: '7pt', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.3px' }}>Colourway</div>
                  <div style={{ fontSize: '8pt', fontWeight: '600' }}>{data.colourway_name}</div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Yarn lines */}
        <div style={{ marginBottom: '7px' }}>
          <div style={{ fontWeight: '600', fontSize: '9pt', marginBottom: '3px', borderLeft: '3px solid #0d9488', paddingLeft: '5px' }}>A. Yarn Costing Details</div>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '8pt' }}>
            <thead>
              <tr style={{ background: '#f1f5f9' }}>
                {['SAP Code','Yarn Name','Gms/Mtr','Wt for Dyeing','Warp/Weft','RM Cost/Mtr','Dyeing Cost/Mtr'].map(h => (
                  <th key={h} style={{ border: '1px solid #e2e8f0', padding: '3px 5px', textAlign: h.includes('Cost') || h.includes('Gms') || h.includes('Wt f') ? 'right' : 'left', fontWeight: '600', fontSize: '7.5pt' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {(data.yarn_lines || []).map((line, i) => {
                const rmCost = (line.gms_per_meter / 1000) * line.cost_per_kg;
                const dyeCost = (line.weight_to_issue_for_dyeing / 1000) * line.dyeing_cost;
                return (
                  <tr key={i} style={{ background: i % 2 === 0 ? '#fff' : '#f8fafc' }}>
                    <td style={{ border: '1px solid #e2e8f0', padding: '2px 5px', fontFamily: 'monospace', color: '#0f766e' }}>{line.sap_code}</td>
                    <td style={{ border: '1px solid #e2e8f0', padding: '2px 5px' }}>{line.yarn_name}</td>
                    <td style={{ border: '1px solid #e2e8f0', padding: '2px 5px', textAlign: 'right', fontFamily: 'monospace' }}>{line.gms_per_meter}</td>
                    <td style={{ border: '1px solid #e2e8f0', padding: '2px 5px', textAlign: 'right', fontFamily: 'monospace' }}>{line.weight_to_issue_for_dyeing}</td>
                    <td style={{ border: '1px solid #e2e8f0', padding: '2px 5px' }}>{line.warp_or_weft}</td>
                    <td style={{ border: '1px solid #e2e8f0', padding: '2px 5px', textAlign: 'right', fontFamily: 'monospace' }}>{formatINR(rmCost)}</td>
                    <td style={{ border: '1px solid #e2e8f0', padding: '2px 5px', textAlign: 'right', fontFamily: 'monospace' }}>{formatINR(dyeCost)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Finishing + Other Costs side by side */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.6fr', gap: '8px', marginBottom: '7px' }}>

          {/* Finishing */}
          <div>
            <div style={{ fontWeight: '600', fontSize: '9pt', marginBottom: '3px', borderLeft: '3px solid #0d9488', paddingLeft: '5px' }}>B. Finishing Processes</div>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '8pt' }}>
              <thead>
                <tr style={{ background: '#f1f5f9' }}>
                  <th style={{ border: '1px solid #e2e8f0', padding: '3px 5px', textAlign: 'left', fontWeight: '600', fontSize: '7.5pt' }}>Process</th>
                  <th style={{ border: '1px solid #e2e8f0', padding: '3px 5px', textAlign: 'right', fontWeight: '600', fontSize: '7.5pt' }}>Cost (₹)</th>
                </tr>
              </thead>
              <tbody>
                {(data.finishing_lines || []).length === 0
                  ? <tr><td colSpan={2} style={{ border: '1px solid #e2e8f0', padding: '4px 5px', color: '#94a3b8', textAlign: 'center' }}>None</td></tr>
                  : (data.finishing_lines || []).map((line, i) => (
                    <tr key={i} style={{ background: i % 2 === 0 ? '#fff' : '#f8fafc' }}>
                      <td style={{ border: '1px solid #e2e8f0', padding: '2px 5px' }}>{line.process_name}</td>
                      <td style={{ border: '1px solid #e2e8f0', padding: '2px 5px', textAlign: 'right', fontFamily: 'monospace' }}>
                        {formatINR(line.cost_override != null ? line.cost_override : line.base_cost)}
                      </td>
                    </tr>
                  ))
                }
              </tbody>
            </table>
          </div>

          {/* Other Costs */}
          <div>
            <div style={{ fontWeight: '600', fontSize: '9pt', marginBottom: '3px', borderLeft: '3px solid #0d9488', paddingLeft: '5px' }}>C. Other Costs</div>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '8pt' }}>
              <thead>
                <tr style={{ background: '#f1f5f9' }}>
                  <th style={{ border: '1px solid #e2e8f0', padding: '3px 5px', textAlign: 'left', fontWeight: '600', fontSize: '7.5pt' }}>Item</th>
                  <th style={{ border: '1px solid #e2e8f0', padding: '3px 5px', textAlign: 'right', fontWeight: '600', fontSize: '7.5pt' }}>Regular</th>
                  <th style={{ border: '1px solid #e2e8f0', padding: '3px 5px', textAlign: 'right', fontWeight: '600', fontSize: '7.5pt' }}>Express</th>
                </tr>
              </thead>
              <tbody>
                {[
                  ['Direct Conversion Cost', formatINR(data.direct_conversion_cost), formatINR(data.express_direct_conversion_cost)],
                  ['Surcharge per Extra Pic', formatINR(data.surcharge_per_extra_pic), formatINR(data.express_surcharge_per_extra_pic)],
                  ['Slow Prod. Surcharge Pics', data.slow_production_surcharge_pics, data.slow_production_surcharge_pics],
                  ['Slow Prod. Surcharge Cost', formatINR(data.slow_production_surcharge_cost), formatINR(data.express_slow_production_surcharge_cost)],
                  ['Freight', formatINR(data.freight), formatINR(data.freight)],
                  ['Depreciation', formatINR(data.depreciation), formatINR(data.express_depreciation)],
                  ['Interest on T/Loan', formatINR(data.interest_on_loan), formatINR(data.interest_on_loan)],
                  ['Rejection %', `${((data.rejection_pct || 0) * 100).toFixed(1)}%`, `${((data.rejection_pct || 0) * 100).toFixed(1)}%`],
                  ['Rejection Cost', formatINR(results.rejection), formatINR(results.rejection)],
                ].map(([lbl, reg, exp], i) => (
                  <tr key={lbl} style={{ background: i % 2 === 0 ? '#fff' : '#f8fafc' }}>
                    <td style={{ border: '1px solid #e2e8f0', padding: '2px 5px' }}>{lbl}</td>
                    <td style={{ border: '1px solid #e2e8f0', padding: '2px 5px', textAlign: 'right', fontFamily: 'monospace' }}>{reg}</td>
                    <td style={{ border: '1px solid #e2e8f0', padding: '2px 5px', textAlign: 'right', fontFamily: 'monospace' }}>{exp}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Summary */}
        <div>
          <div style={{ fontWeight: '600', fontSize: '9pt', marginBottom: '3px', borderLeft: '3px solid #0d9488', paddingLeft: '5px' }}>D. Costing Summary</div>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '8pt' }}>
            <thead>
              <tr style={{ background: '#f1f5f9' }}>
                <th style={{ border: '1px solid #e2e8f0', padding: '3px 5px', textAlign: 'left', fontWeight: '600', fontSize: '7.5pt' }}>Component</th>
                <th style={{ border: '1px solid #e2e8f0', padding: '3px 5px', textAlign: 'right', fontWeight: '600', fontSize: '7.5pt' }}>Regular (₹)</th>
                <th style={{ border: '1px solid #e2e8f0', padding: '3px 5px', textAlign: 'right', fontWeight: '600', fontSize: '7.5pt' }}>Express (₹)</th>
              </tr>
            </thead>
            <tbody>
              {[
                ['Total Yarn Cost', results.totalYarnCost, results.totalYarnCost, false],
                ['Total Dyeing Cost', results.totalDyeingCost, results.totalDyeingCost, false],
                ['Total Finishing Cost', results.totalFinishingCost, results.totalFinishingCost, false],
                ['Rejection Cost', results.rejection, results.rejection, false],
                ['Total Cost CIF', results.totalCostCIF, results.expressCostCIF, true],
                ['Total Cost FOB', results.totalCostFOB, results.expressCostFOB, true],
              ].map(([lbl, reg, exp, bold], i) => (
                <tr key={lbl} style={{ background: bold ? '#f0fdfa' : (i % 2 === 0 ? '#fff' : '#f8fafc') }}>
                  <td style={{ border: '1px solid #e2e8f0', padding: bold ? '4px 5px' : '2px 5px', fontWeight: bold ? '700' : '400' }}>{lbl}</td>
                  <td style={{ border: '1px solid #e2e8f0', padding: bold ? '4px 5px' : '2px 5px', textAlign: 'right', fontFamily: 'monospace', fontWeight: bold ? '700' : '400' }}>{formatINR(reg)}</td>
                  <td style={{ border: '1px solid #e2e8f0', padding: bold ? '4px 5px' : '2px 5px', textAlign: 'right', fontFamily: 'monospace', fontWeight: bold ? '700' : '400' }}>{formatINR(exp)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {data.notes && (
          <div style={{ marginTop: '8px', padding: '6px 8px', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '3px', fontSize: '8pt' }}>
            <span style={{ color: '#94a3b8', fontWeight: '600' }}>Notes: </span>{data.notes}
          </div>
        )}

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
      {/* ── END PRINT SHEET ── */}

      {/* Fabric Info */}
      <div className="card no-print">
        <h3 className="font-semibold text-slate-700 mb-4">A. Fabric Information</h3>
        <div className="grid grid-cols-6 gap-4">
          <InfoRow label="Design Code" value={data.design_code} />
          <InfoRow label="Design Name" value={data.design_name} />
          <InfoRow label="Costing Weight (g/m)" value={data.costing_weight_per_meter} />
          <InfoRow label="Fabric Weight (g/m)" value={data.fabric_weight_per_meter} />
          <InfoRow label="Width (cms)" value={data.width_cms} />
          <InfoRow label="Final PPC" value={data.final_ppc} />
          {data.horizontal_repeat != null && <InfoRow label="Horizontal Repeat (cm)" value={data.horizontal_repeat} />}
          {data.vertical_repeat != null && <InfoRow label="Vertical Repeat (cm)" value={data.vertical_repeat} />}
        </div>
        {(data.composition || data.customer_name) && (
          <div className="mt-4 grid grid-cols-2 gap-4">
            {data.composition && (
              <div>
                <p className="text-xs text-slate-500 uppercase tracking-wider font-medium mb-1">Composition</p>
                <p className="text-sm text-slate-700 whitespace-pre-wrap">{data.composition}</p>
              </div>
            )}
            {data.customer_name && (
              <div>
                <p className="text-xs text-slate-500 uppercase tracking-wider font-medium mb-1">Customer Name</p>
                <p className="text-sm text-slate-700">{data.customer_name}</p>
              </div>
            )}
          </div>
        )}
        {(data.artist_name || data.designer_name || data.weave_technician_name || data.colourway_name) && (
          <div className="mt-4 grid grid-cols-4 gap-4">
            {[
              ['Artist', data.artist_name],
              ['Concept Designer', data.designer_name],
              ['Weave Technician', data.weave_technician_name],
              ['Colourway', data.colourway_name],
            ].filter(([, v]) => v).map(([label, value]) => (
              <div key={label}>
                <p className="text-xs text-slate-500 uppercase tracking-wider font-medium mb-1">{label}</p>
                <p className="text-sm text-slate-700">{value}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Yarn Lines */}
      <div className="card no-print">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-semibold text-slate-700">B. Yarn Lines</h3>
          {data.costing_weight_per_meter > 0 && (
            <span className={`no-print inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold ${
              checkOk ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
            }`}>
              {checkOk ? '✓ Match' : `✗ Mismatch (${(totalGms - data.costing_weight_per_meter).toFixed(2)}g)`}
              {' '}— Total: {totalGms.toFixed(2)}g / Costing: {data.costing_weight_per_meter}g
            </span>
          )}
        </div>
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-slate-50">
              <th className="table-th">SAP Code</th>
              <th className="table-th">Yarn Name</th>
              <th className="table-th text-right">Gms/Meter</th>
              <th className="table-th text-right">Wt. for Dyeing</th>
              <th className="table-th">Warp/Weft</th>
              <th className="table-th text-right">RM Cost/Mtr</th>
              <th className="table-th text-right">Dyeing Cost/Mtr</th>
            </tr>
          </thead>
          <tbody>
            {(data.yarn_lines || []).map((line, i) => {
              const rmCost = (line.gms_per_meter / 1000) * line.cost_per_kg;
              const dyeCost = (line.weight_to_issue_for_dyeing / 1000) * line.dyeing_cost;
              return (
                <tr key={i} className="border-t border-slate-100">
                  <td className="table-td font-mono font-medium text-teal-700">{line.sap_code}</td>
                  <td className="table-td">{line.yarn_name}</td>
                  <td className="table-td text-right font-mono">{line.gms_per_meter}</td>
                  <td className="table-td text-right font-mono">{line.weight_to_issue_for_dyeing}</td>
                  <td className="table-td">
                    <span className={`px-2 py-0.5 rounded text-xs font-medium ${
                      line.warp_or_weft === 'Warp' ? 'bg-blue-50 text-blue-700' : 'bg-amber-50 text-amber-700'
                    }`}>{line.warp_or_weft}</span>
                  </td>
                  <td className="table-td text-right font-mono text-slate-500">{formatINR(rmCost)}</td>
                  <td className="table-td text-right font-mono text-slate-500">{formatINR(dyeCost)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Finishing Lines */}
      <div className="card no-print">
        <h3 className="font-semibold text-slate-700 mb-4">C. Finishing Processes</h3>
        <table className="w-full text-sm">
          <thead>
            <tr className="bg-slate-50">
              <th className="table-th">Process Name</th>
              <th className="table-th text-right">Cost (₹)</th>
            </tr>
          </thead>
          <tbody>
            {(data.finishing_lines || []).length === 0 ? (
              <tr><td colSpan={2} className="table-td text-center text-slate-400 py-4">None</td></tr>
            ) : (data.finishing_lines || []).map((line, i) => (
              <tr key={i} className="border-t border-slate-100">
                <td className="table-td">{line.process_name}</td>
                <td className="table-td text-right font-mono">
                  {formatINR(line.cost_override != null ? line.cost_override : line.base_cost)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Other Costs */}
      <div className="card no-print">
        <h3 className="font-semibold text-slate-700 mb-4">D. Other Costs</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50">
                <th className="table-th">Field</th>
                <th className="table-th text-right">Regular</th>
                <th className="table-th text-right">Express</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {[
                ['Direct Conversion Cost', data.direct_conversion_cost, data.express_direct_conversion_cost, false],
                ['Surcharge per Extra Pic', data.surcharge_per_extra_pic, data.express_surcharge_per_extra_pic, false],
                ['Slow Production Surcharge Pics', data.slow_production_surcharge_pics, data.slow_production_surcharge_pics, true],
                ['Slow Production Surcharge Cost', data.slow_production_surcharge_cost, data.express_slow_production_surcharge_cost, false],
                ['Freight', data.freight, data.express_freight, false],
                ['Depreciation', data.depreciation, data.express_depreciation, false],
                ['Interest on T/Loan', data.interest_on_loan, data.interest_on_loan, false],
              ].map(([label, reg, exp, isPlainNumber]) => (
                <tr key={label}>
                  <td className="table-td text-slate-600">{label}</td>
                  <td className="table-td text-right font-mono">{isPlainNumber ? reg : (typeof reg === 'number' ? formatINR(reg) : reg)}</td>
                  <td className="table-td text-right font-mono">{isPlainNumber ? exp : (typeof exp === 'number' ? formatINR(exp) : exp)}</td>
                </tr>
              ))}
              <tr>
                <td className="table-td text-slate-600">Rejection %</td>
                <td className="table-td text-right font-mono" colSpan={2}>{((data.rejection_pct || 0) * 100).toFixed(2)}%</td>
              </tr>
              <tr>
                <td className="table-td text-slate-600">Designing Cost</td>
                <td className="table-td text-right font-mono" colSpan={2}>{formatINR(data.designing_cost)}</td>
              </tr>
            </tbody>
          </table>
        </div>
        {data.notes && (
          <div className="mt-4 p-3 bg-slate-50 rounded-lg text-sm text-slate-600">
            <p className="font-medium text-slate-500 text-xs mb-1">Notes</p>
            {data.notes}
          </div>
        )}
      </div>

      {/* Version History */}
      {versions.length > 1 && (
        <div className="card no-print">
          <h3 className="font-semibold text-slate-700 mb-4">Version History</h3>
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-slate-50">
                <th className="table-th">Version</th>
                <th className="table-th">Date</th>
                <th className="table-th text-right">Total CIF</th>
                <th className="table-th text-right">Total FOB</th>
                <th className="table-th"></th>
              </tr>
            </thead>
            <tbody>
              {versions.map((v) => (
                <tr key={v.id} className={`border-t border-slate-100 ${v.id === parseInt(id) ? 'bg-teal-50' : ''}`}>
                  <td className="table-td">
                    <span className={`px-2 py-0.5 rounded text-xs font-bold ${v.is_latest ? 'bg-teal-100 text-teal-700' : 'bg-slate-100 text-slate-500'}`}>
                      V{v.version || 1}
                    </span>
                    {v.is_latest ? <span className="ml-2 text-xs text-teal-500">Latest</span> : null}
                    {v.id === parseInt(id) ? <span className="ml-2 text-xs text-slate-400">← viewing</span> : null}
                  </td>
                  <td className="table-td text-slate-500 text-xs">
                    {new Date(v.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
                  </td>
                  <td className="table-td text-right font-mono">{formatINR(v.total_cost_cif)}</td>
                  <td className="table-td text-right font-mono">{formatINR(v.total_cost_fob)}</td>
                  <td className="table-td text-right">
                    {v.id !== parseInt(id) && (
                      <button onClick={() => navigate(`/costings/${v.id}`)} className="text-teal-600 hover:text-teal-700 text-xs font-medium">View</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Summary */}
      <div className="card no-print bg-gradient-to-br from-slate-50 to-teal-50 border-teal-100">
        <h3 className="font-semibold text-slate-700 mb-4">F. Costing Summary</h3>
        <table className="w-full">
          <thead>
            <tr>
              <th className="px-4 py-2 text-left text-xs font-semibold text-slate-500 uppercase tracking-wider">Component</th>
              <th className="px-4 py-2 text-right text-xs font-semibold text-slate-500 uppercase tracking-wider">Regular</th>
              <th className="px-4 py-2 text-right text-xs font-semibold text-slate-500 uppercase tracking-wider">Express</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            <SummaryRow label="Total Yarn Cost"            regular={results.totalYarnCost}                               express={results.totalYarnCost} />
            <SummaryRow label="Total Dyeing Cost"          regular={results.totalDyeingCost}                             express={results.totalDyeingCost} />
            <SummaryRow label="Direct Conversion Cost"     regular={data.direct_conversion_cost}                         express={data.express_direct_conversion_cost} />
            <SummaryRow label="Slow Production Surcharge"  regular={data.slow_production_surcharge_cost}                 express={data.express_slow_production_surcharge_cost} />
            <SummaryRow label="Freight"                    regular={results.freight}                                     express={results.freight} />
            <SummaryRow label="Depreciation"               regular={data.depreciation}                                   express={data.express_depreciation} />
            <SummaryRow label="Interest on T/Loan"         regular={data.interest_on_loan}                               express={data.interest_on_loan} />
            <SummaryRow label="Finishing"                  regular={results.totalFinishingCost}                          express={results.totalFinishingCost} />
            <SummaryRow label="Rejection"                  regular={results.rejection}                                   express={results.rejection} />
            <SummaryRow label="Twisting Surcharge for Yarn" regular={(data.twisting_surcharge_pct || 0) * results.totalYarnCost} express={(data.twisting_surcharge_pct || 0) * results.totalYarnCost} />
            <SummaryRow label="Designing"                  regular={data.designing_cost}                                 express={data.designing_cost} />
            <SummaryRow label="Total Cost CIF"             regular={results.totalCostCIF}                                express={results.expressCostCIF} bold />
            <SummaryRow label="Total Cost FOB"             regular={results.totalCostFOB}                                express={results.expressCostFOB} bold />
          </tbody>
        </table>
      </div>

      {/* Update Prices Confirmation Dialog */}
      {showUpdateDialog && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50" onClick={() => setShowUpdateDialog(false)}>
          <div className="bg-white rounded-xl shadow-xl p-6 w-[480px] max-h-[80vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <h3 className="text-lg font-semibold text-slate-800 mb-1">
              Update to Version {(data.version || 1) + 1}
            </h3>
            <p className="text-sm text-slate-500 mb-4">
              This will create a new version of <span className="font-mono font-semibold">{data.design_code}</span> with current yarn master prices. The previous version is preserved.
            </p>
            {priceChanges.length > 0 && (
              <div className="mb-4">
                <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-2">Price changes since V{data.version || 1}</p>
                <table className="w-full text-sm">
                  <tbody>
                    {priceChanges.map((l, i) => {
                      const diff = l.master_price_per_kg - l.price_per_kg_snapshot;
                      return (
                        <tr key={i} className="border-t border-slate-100">
                          <td className="py-1.5 text-slate-700">{l.yarn_name || l.sap_code}</td>
                          <td className="py-1.5 text-right font-mono text-slate-500">₹{l.price_per_kg_snapshot?.toFixed(0)}</td>
                          <td className="py-1.5 text-center text-slate-400 px-2">→</td>
                          <td className="py-1.5 text-right font-mono font-semibold">₹{l.master_price_per_kg?.toFixed(0)}</td>
                          <td className={`py-1.5 text-right text-xs font-semibold ${diff > 0 ? 'text-red-500' : 'text-green-600'}`}>
                            {diff > 0 ? '+' : ''}₹{diff.toFixed(0)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            <div className="flex gap-3 justify-end">
              <button onClick={() => setShowUpdateDialog(false)} className="btn-secondary text-sm">Cancel</button>
              <button onClick={handleUpdatePrices} disabled={updating} className="bg-amber-500 hover:bg-amber-600 text-white font-semibold px-4 py-2 rounded-lg text-sm disabled:opacity-50">
                {updating ? 'Creating...' : `Create V${(data.version || 1) + 1}`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
