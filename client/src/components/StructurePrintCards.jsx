import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { fetchStructureCardData } from '../api/structures.js';
import { getImageUrl } from '../api/images.js';

// ── Print CSS injected into <head> for reliable browser support ────────────
// Styles inside React's render tree (body) are often ignored for @page rules.
const PRINT_CSS = `
  @page {
    size: 3.5in 8.5in portrait;
    margin: 0.15in;
  }
  @media print {
    * {
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
      color-adjust: exact !important;
    }
    html, body {
      margin: 0 !important;
      padding: 0 !important;
      background: white !important;
      width: 3.5in !important;
    }
    .no-print {
      display: none !important;
    }
    .print-cards-wrapper {
      display: block !important;
    }
    .print-card {
      break-after: page;
      page-break-after: always;
    }
    .print-card:last-child {
      break-after: auto;
      page-break-after: auto;
    }
    img {
      max-width: 100% !important;
      display: block !important;
    }
  }
  @media screen {
    body {
      background: #e5e7eb !important;
    }
  }
`;

function useHeadStyle(css) {
  useEffect(() => {
    const el = document.createElement('style');
    el.setAttribute('data-id', 'structure-print-css');
    el.textContent = css;
    document.head.appendChild(el);
    return () => el.remove();
  }, []);
}

// ── Helpers ────────────────────────────────────────────────────────────────

function formatDate(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return dateStr;
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

function fmt1(n) {
  const v = parseFloat(n);
  return isNaN(v) ? null : v.toFixed(1);
}

function fmt0(n) {
  const v = parseFloat(n);
  return isNaN(v) ? null : Math.round(v).toString();
}

function INR(n) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency', currency: 'INR', maximumFractionDigits: 0,
  }).format(n || 0);
}

// ── Sub-components ─────────────────────────────────────────────────────────

const HR = () => (
  <div style={{ borderTop: '0.5px solid #bbb', margin: '4px 0' }} />
);

function InfoRow({ label, value }) {
  if (value === null || value === undefined || value === '') return null;
  return (
    <div style={{ display: 'flex', gap: '4px', lineHeight: '1.4', marginBottom: '1px' }}>
      <span style={{ color: '#777', fontSize: '6pt', whiteSpace: 'nowrap', flexShrink: 0 }}>
        {label}:
      </span>
      <span style={{ color: '#111', fontSize: '6.5pt', fontWeight: '500' }}>{value}</span>
    </div>
  );
}

function SectionHeader({ children }) {
  return (
    <div style={{
      fontSize: '5pt', fontWeight: '700', textTransform: 'uppercase',
      letterSpacing: '0.06em', color: '#555', marginBottom: '2px',
    }}>
      {children}
    </div>
  );
}

function YarnTable({ yarns }) {
  if (!yarns?.length) {
    return <div style={{ fontSize: '5.5pt', color: '#aaa', padding: '2px 0' }}>—</div>;
  }
  return (
    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '5.5pt' }}>
      <thead>
        <tr style={{ borderBottom: '0.5px solid #ccc' }}>
          <th style={{ textAlign: 'left',  padding: '1px 2px 1px 0', color: '#666', fontWeight: '600', width: '58%' }}>Yarn</th>
          <th style={{ textAlign: 'right', padding: '1px 2px',       color: '#666', fontWeight: '600', width: '21%' }}>Fab Wt</th>
          <th style={{ textAlign: 'right', padding: '1px 0 1px 2px', color: '#666', fontWeight: '600', width: '21%' }}>Cost Wt</th>
        </tr>
      </thead>
      <tbody>
        {yarns.map((y, i) => {
          const name    = y.sap_code || y.yarn_name || y.quality || '—';
          const subname = y.sap_code && y.yarn_name ? y.yarn_name : null;
          return (
            <tr key={i} style={{ borderBottom: '0.3px solid #eee' }}>
              <td style={{ padding: '1.5px 2px 1.5px 0', lineHeight: '1.3' }}>
                <div style={{ fontWeight: '600', color: '#111' }}>{name}</div>
                {subname && <div style={{ color: '#666', fontSize: '5pt' }}>{subname}</div>}
              </td>
              <td style={{ textAlign: 'right', padding: '1.5px 2px',       fontFamily: 'monospace', color: '#333' }}>
                {y.fabric_weight_gms   != null ? Number(y.fabric_weight_gms).toFixed(2)   : '—'}
              </td>
              <td style={{ textAlign: 'right', padding: '1.5px 0 1.5px 2px', fontFamily: 'monospace', color: '#333' }}>
                {y.costing_weight_gms  != null ? Number(y.costing_weight_gms).toFixed(2)  : '—'}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

// ── Main card ──────────────────────────────────────────────────────────────

function StructureCard({ data }) {
  const { structure: s, warpYarns, weftYarns, composition, costing, image } = data;

  // Only show Special column if express differs meaningfully from regular
  const hasExpress = costing &&
    (Math.abs((costing.express_cif || 0) - (costing.regular_cif || 0)) > 0);

  const widthFmt  = fmt1(s.finished_width_cms);
  const hRepeat   = fmt1(s.horizontal_repeat_cms);
  const vRepeat   = fmt1(s.actual_height_cms);
  const ppcAvg    = (s.avg_ppc ?? s.final_ppc) != null ? fmt1(s.avg_ppc ?? s.final_ppc) : null;
  const ppcWoven  = s.woven_ppc   != null ? fmt1(s.woven_ppc)   : null;
  const wtPerMtr  = s.fabric_wt_per_mtr != null ? fmt0(s.fabric_wt_per_mtr) : null;

  return (
    <div
      className="print-card"
      style={{
        width: '3.5in',
        minHeight: '8.5in',
        fontFamily: 'Arial, Helvetica, sans-serif',
        padding: '0.15in',
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        border: '1px solid #ccc',
        background: '#fff',
        // Prevent browser from splitting card across pages
        breakInside: 'avoid',
      }}
    >
      {/* Header */}
      <div style={{ textAlign: 'center', borderBottom: '1px solid #222', paddingBottom: '4px', marginBottom: '4px' }}>
        <div style={{ fontSize: '15pt', fontWeight: '900', letterSpacing: '0.18em', color: '#111', lineHeight: '1.1' }}>
          JSML
        </div>
        <div style={{ fontSize: '4.5pt', color: '#888', letterSpacing: '0.12em', textTransform: 'uppercase', marginTop: '1px' }}>
          Jacquard Weavers
        </div>
      </div>

      {/* Identity */}
      <InfoRow label="Date"               value={formatDate(s.date)} />
      <InfoRow label="JSML Design Code"   value={s.jsml_code} />
      <InfoRow label="Studio Design Name" value={s.design_name} />
      <InfoRow label="Reference"          value={s.reference} />
      <InfoRow label="Designer"           value={s.done_by} />

      <HR />

      {/* Fabric details — 2-column grid */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', columnGap: '6px', rowGap: '1px' }}>
        {wtPerMtr   && <InfoRow label="Wt/Mtr"    value={`${wtPerMtr} g/m`} />}
        {widthFmt   && <InfoRow label="Width"      value={`${widthFmt} cm`} />}
        {hRepeat    && <InfoRow label="H. Repeat"  value={`${hRepeat} cm`} />}
        {vRepeat    && <InfoRow label="V. Repeat"  value={`${vRepeat} cm`} />}
      </div>

      {/* Composition */}
      {composition.length > 0 && (
        <>
          <HR />
          <SectionHeader>Composition</SectionHeader>
          {composition.map((c, i) => (
            <div key={i} style={{ fontSize: '6.5pt', color: '#111', lineHeight: '1.35', marginBottom: '0.5px' }}>
              {c.pct}% {c.fibre}
            </div>
          ))}
        </>
      )}

      {/* Finishing */}
      {s.finish_given && (
        <>
          <HR />
          <InfoRow label="Finishing" value={s.finish_given} />
        </>
      )}

      <HR />

      {/* Warp yarns */}
      <SectionHeader>Warp Yarn Details</SectionHeader>
      {s.epi != null && (
        <div style={{ fontSize: '6pt', marginBottom: '2px' }}>
          <span style={{ color: '#777' }}>EPI: </span>
          <span style={{ fontWeight: '600', color: '#111' }}>{s.epi}</span>
        </div>
      )}
      <YarnTable yarns={warpYarns} />

      <HR />

      {/* Weft yarns */}
      <SectionHeader>Weft Yarn Details</SectionHeader>
      {(ppcWoven || ppcAvg) && (
        <div style={{ fontSize: '6pt', marginBottom: '2px', display: 'flex', gap: '10px' }}>
          {ppcWoven && (
            <span>
              <span style={{ color: '#777' }}>PPC: </span>
              <span style={{ fontWeight: '600', color: '#111' }}>{ppcWoven}</span>
            </span>
          )}
          {ppcAvg && (
            <span>
              <span style={{ color: '#777' }}>Avg PPC: </span>
              <span style={{ fontWeight: '600', color: '#111' }}>{ppcAvg}</span>
            </span>
          )}
        </div>
      )}
      <YarnTable yarns={weftYarns} />

      {/* CIF / FOB */}
      {costing && (
        <>
          <HR />
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '6pt' }}>
            <thead>
              <tr>
                <th style={{ textAlign: 'left',  padding: '1px 2px 1px 0', color: '#666', fontWeight: '600' }}></th>
                <th style={{ textAlign: 'right', padding: '1px 3px',       color: '#666', fontWeight: '600' }}>Regular</th>
                {hasExpress && (
                  <th style={{ textAlign: 'right', padding: '1px 0 1px 2px', color: '#666', fontWeight: '600' }}>Special</th>
                )}
              </tr>
            </thead>
            <tbody>
              {[['CIF', 'regular_cif', 'express_cif'], ['FOB', 'regular_fob', 'express_fob']].map(([label, regKey, expKey]) => (
                <tr key={label}>
                  <td style={{ padding: '1px 2px 1px 0', color: '#555' }}>{label}</td>
                  <td style={{ textAlign: 'right', padding: '1px 3px', fontFamily: 'monospace', fontWeight: '700', color: '#111' }}>
                    {INR(costing[regKey])}
                  </td>
                  {hasExpress && (
                    <td style={{ textAlign: 'right', padding: '1px 0 1px 2px', fontFamily: 'monospace', color: '#555' }}>
                      {costing[expKey] ? INR(costing[expKey]) : '—'}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {/* Photo */}
      <HR />
      {image ? (
        <div style={{ flex: 1, minHeight: '1.0in', maxHeight: '1.4in', overflow: 'hidden' }}>
          <img
            src={getImageUrl(image.filename)}
            alt="Design"
            style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
          />
        </div>
      ) : (
        <div style={{
          height: '0.7in', border: '1px dashed #ccc',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          color: '#ccc', fontSize: '5.5pt',
        }}>
          No photo uploaded
        </div>
      )}
    </div>
  );
}

// ── Page component ─────────────────────────────────────────────────────────

export default function StructurePrintCards() {
  const [searchParams] = useSearchParams();
  const [cards, setCards]   = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError]   = useState(null);

  // Inject print CSS into <head> — this is the key fix.
  // Styles inside React's render tree (#root / body) are unreliable for
  // @page rules and print media queries in Chrome/Edge.
  useHeadStyle(PRINT_CSS);

  const ids = (searchParams.get('ids') || '').split(',').map(s => s.trim()).filter(Boolean);

  useEffect(() => {
    if (!ids.length) { setLoading(false); return; }
    Promise.all(ids.map(id => fetchStructureCardData(id)))
      .then(results => { setCards(results); setLoading(false); })
      .catch(e => { setError(e.message); setLoading(false); });
  }, []);

  // Auto-print once data is loaded and React has rendered
  useEffect(() => {
    if (!loading && cards.length > 0) {
      const t = setTimeout(() => window.print(), 800);
      return () => clearTimeout(t);
    }
  }, [loading, cards]);

  if (loading) {
    return <div style={{ padding: '24px', fontFamily: 'sans-serif', color: '#555' }}>Loading card data…</div>;
  }
  if (error) {
    return <div style={{ padding: '24px', fontFamily: 'sans-serif', color: '#c00' }}>Error: {error}</div>;
  }
  if (!cards.length) {
    return <div style={{ padding: '24px', fontFamily: 'sans-serif', color: '#555' }}>No structures selected.</div>;
  }

  return (
    <>
      {/* Screen-only toolbar */}
      <div className="no-print" style={{
        padding: '16px 24px', display: 'flex', alignItems: 'center', gap: '8px',
        fontFamily: 'system-ui, sans-serif', background: '#f1f5f9',
        borderBottom: '1px solid #e2e8f0',
      }}>
        <button
          onClick={() => window.print()}
          style={{
            padding: '8px 18px', background: '#0d9488', color: 'white',
            border: 'none', borderRadius: '6px', cursor: 'pointer',
            fontSize: '13px', fontWeight: '600',
          }}
        >
          Print
        </button>
        <button
          onClick={() => window.close()}
          style={{
            padding: '8px 14px', background: '#64748b', color: 'white',
            border: 'none', borderRadius: '6px', cursor: 'pointer', fontSize: '13px',
          }}
        >
          Close
        </button>
        <span style={{ color: '#6b7280', fontSize: '12px', marginLeft: '4px' }}>
          {cards.length} card{cards.length !== 1 ? 's' : ''} · 3.5 × 8.5 in · auto-prints on open
        </span>
      </div>

      {/* Cards */}
      <div
        className="print-cards-wrapper"
        style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '24px', alignItems: 'flex-start' }}
      >
        {cards.map((data, i) => (
          <StructureCard key={i} data={data} />
        ))}
      </div>
    </>
  );
}
