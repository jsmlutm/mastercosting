import React, { useState, useRef } from 'react';
import toast from 'react-hot-toast';

function ImportSection({ title, templateUrl, templateFilename, importUrl, resultRenderer, borderColor = 'border-teal-500', supportsConflicts = false }) {
  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [selectedConflicts, setSelectedConflicts] = useState([]);
  const inputRef = useRef();

  const handleDownload = () => {
    const a = document.createElement('a');
    a.href = templateUrl;
    a.download = templateFilename;
    a.click();
  };

  const doImport = async (overwriteCodes = []) => {
    if (!file) return;
    setLoading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      if (overwriteCodes.length > 0) {
        fd.append('overwriteCodes', JSON.stringify(overwriteCodes));
      }
      const res = await fetch(importUrl, { method: 'POST', body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Import failed');
      setResult(data);
      setSelectedConflicts([]);
      if (!data.conflicts || data.conflicts.length === 0) {
        toast.success('Import complete');
      }
    } catch (e) {
      toast.error(e.message);
    } finally {
      setLoading(false);
    }
  };

  const handleImport = () => doImport([]);

  const handleProceedWithSelected = () => doImport(selectedConflicts);

  const toggleConflict = (code) => {
    setSelectedConflicts(prev =>
      prev.includes(code) ? prev.filter(c => c !== code) : [...prev, code]
    );
  };

  const hasConflicts = supportsConflicts && result && result.conflicts && result.conflicts.length > 0;

  return (
    <div className={`border-l-4 ${borderColor} pl-4 space-y-3`}>
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</p>

      {/* Download template */}
      <button
        type="button"
        onClick={handleDownload}
        className="btn-secondary text-xs py-1 px-3"
      >
        ⬇ Download Template
      </button>

      {/* File drop zone */}
      <div className="border-2 border-dashed border-slate-200 rounded-lg py-2 px-3 text-center hover:border-teal-400 transition-colors">
        <input
          ref={inputRef}
          type="file"
          accept=".xlsx,.xls"
          className="hidden"
          id={`file-${title.replace(/\s+/g, '-')}`}
          onChange={e => { setFile(e.target.files[0]); setResult(null); setSelectedConflicts([]); }}
        />
        <label htmlFor={`file-${title.replace(/\s+/g, '-')}`} className="cursor-pointer block">
          {file ? (
            <span className="text-teal-600 text-sm font-medium">📄 {file.name}</span>
          ) : (
            <span className="text-slate-400 text-sm">Click to select .xlsx file</span>
          )}
        </label>
      </div>

      {/* Import button */}
      <button
        type="button"
        onClick={handleImport}
        disabled={loading || !file}
        className="btn-primary text-sm py-1.5 px-4 disabled:opacity-50"
      >
        {loading ? (
          <span className="flex items-center gap-2">
            <svg className="animate-spin h-3.5 w-3.5" viewBox="0 0 24 24" fill="none">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
            </svg>
            Importing...
          </span>
        ) : 'Import'}
      </button>

      {/* Result */}
      {result && (
        <div className="space-y-2">
          {/* Success summary (show even when conflicts exist) */}
          {(result.created > 0 || result.updated > 0) && (
            <div className="bg-green-50 border border-green-200 rounded-lg p-3 text-sm text-green-800">
              {resultRenderer(result)}
            </div>
          )}

          {/* Skipped rows */}
          {result.skipped && result.skipped.length > 0 && (
            <div className="bg-amber-50 border border-amber-200 rounded-lg p-3">
              <p className="text-amber-700 text-xs font-semibold mb-1">Skipped rows:</p>
              <ul className="space-y-0.5">
                {result.skipped.map((s, i) => (
                  <li key={i} className="text-amber-600 text-xs">
                    Row {s.row}{s.value ? ` (${s.value})` : ''}: {s.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Conflict resolution */}
          {hasConflicts && (
            <div className="bg-orange-50 border border-orange-300 rounded-lg p-3">
              <p className="text-orange-800 text-sm font-semibold mb-1">
                ⚠ {result.conflicts.length} manually-entered costing{result.conflicts.length > 1 ? 's were' : ' was'} skipped
              </p>
              <p className="text-orange-700 text-xs mb-2">
                These costings exist in the app and were entered manually. Select which ones to overwrite with the imported data:
              </p>
              <ul className="space-y-1 mb-3">
                {result.conflicts.map(c => (
                  <li key={c.design_code} className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      id={`conflict-${c.design_code}`}
                      checked={selectedConflicts.includes(c.design_code)}
                      onChange={() => toggleConflict(c.design_code)}
                      className="rounded border-orange-300 text-orange-600 focus:ring-orange-500"
                    />
                    <label htmlFor={`conflict-${c.design_code}`} className="text-orange-800 text-sm font-medium cursor-pointer">
                      {c.design_code}
                    </label>
                  </li>
                ))}
              </ul>
              <button
                type="button"
                onClick={handleProceedWithSelected}
                disabled={loading || selectedConflicts.length === 0}
                className="text-xs py-1 px-3 bg-orange-600 text-white rounded-lg hover:bg-orange-700 disabled:opacity-40 transition-colors"
              >
                Overwrite selected ({selectedConflicts.length})
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function ImportModal({ onClose }) {
  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-2xl flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between flex-shrink-0">
          <h3 className="font-semibold text-slate-800">Import Data from Excel</h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600 text-xl leading-none">×</button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-6 overflow-y-auto max-h-[85vh]">

          {/* Section 1: Yarn List */}
          <ImportSection
            title="Yarn List"
            templateUrl="/api/import/templates/yarns"
            templateFilename="Yarn_Upload_Template.xlsx"
            importUrl="/api/import/yarns"
            resultRenderer={r => {
              const parts = [];
              if (r.updated > 0) parts.push(`${r.updated} yarn${r.updated !== 1 ? 's' : ''} updated (${r.fieldsChanged || 0} field${r.fieldsChanged !== 1 ? 's' : ''} changed)`);
              if (r.created > 0) parts.push(`${r.created} yarn${r.created !== 1 ? 's' : ''} added as new`);
              return parts.length > 0 ? parts.join(', ') : 'No changes';
            }}
          />
          <div className="ml-4 p-3 bg-blue-50 border border-blue-200 rounded-lg text-xs text-blue-700">
            ℹ After importing, add composition data to each yarn in the Yarn List for accurate fabric composition calculations in the Structure Calculator.
          </div>

          <hr className="border-slate-100" />

          {/* Section 2: Finishing Processes */}
          <ImportSection
            title="Finishing Processes"
            templateUrl="/api/import/templates/finishings"
            templateFilename="Finishing_Upload_Template.xlsx"
            importUrl="/api/import/finishings"
            resultRenderer={r => {
              const parts = [];
              if (r.updated > 0) parts.push(`${r.updated} process${r.updated !== 1 ? 'es' : ''} updated (${r.fieldsChanged || 0} field${r.fieldsChanged !== 1 ? 's' : ''} changed)`);
              if (r.created > 0) parts.push(`${r.created} process${r.created !== 1 ? 'es' : ''} added as new`);
              return parts.length > 0 ? parts.join(', ') : 'No changes';
            }}
          />

          <hr className="border-slate-100" />

          {/* Section 3: Fabric Costings */}
          <ImportSection
            title="Fabric Costings"
            templateUrl="/api/import/templates/costings"
            templateFilename="Costing_Upload_Template.xlsx"
            importUrl="/api/import/costings"
            supportsConflicts={true}
            resultRenderer={r =>
              `${(r.created || 0) + (r.updated || 0)} costings imported (${r.created || 0} created, ${r.updated || 0} updated)`
            }
          />

        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-100 flex-shrink-0 flex justify-end">
          <button onClick={onClose} className="btn-secondary">Close</button>
        </div>
      </div>
    </div>
  );
}
