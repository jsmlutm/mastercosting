import React, { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { fetchSettings, saveSettings } from '../api/settings.js';

const Field = ({ label, note, value, onChange }) => (
  <div>
    <label className="label">{label}</label>
    {note && <p className="text-xs text-slate-400 mb-1">{note}</p>}
    <input
      className="input font-mono"
      type="number"
      step="any"
      value={value}
      onChange={e => onChange(parseFloat(e.target.value) || 0)}
    />
  </div>
);

export default function MasterSettings() {
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetchSettings().then(setForm).catch(() => toast.error('Failed to load settings'));
  }, []);

  const set = (key, val) => setForm(f => ({ ...f, [key]: val }));

  const handleSave = async () => {
    setSaving(true);
    try {
      await saveSettings(form);
      toast.success('Master settings saved');
    } catch (e) {
      toast.error('Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  if (!form) {
    return (
      <div className="space-y-4">
        <h2 className="text-xl font-bold text-slate-800">Master Settings</h2>
        <div className="card text-slate-400 text-sm">Loading…</div>
      </div>
    );
  }

  return (
    <div className="space-y-4 max-w-2xl">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-slate-800">Master Settings</h2>
          <p className="text-sm text-slate-500 mt-0.5">Global defaults applied to all new costings. These fields are read-only in the costing form.</p>
        </div>
        <button onClick={handleSave} disabled={saving} className="btn-primary text-xs px-3 py-1.5">
          {saving ? 'Saving…' : 'Save Changes'}
        </button>
      </div>

      <div className="card space-y-6">
        <div>
          <h3 className="font-semibold text-slate-700 mb-4 pb-2 border-b border-slate-100">Surcharge per Extra Pic</h3>
          <div className="grid grid-cols-2 gap-4">
            <Field
              label="Regular (₹/pic)"
              note="Rate × (Final PPC − Surcharge Pics)"
              value={form.surcharge_per_extra_pic}
              onChange={v => set('surcharge_per_extra_pic', v)}
            />
            <Field
              label="Express (₹/pic)"
              note="Rate × (Final PPC − Surcharge Pics)"
              value={form.express_surcharge_per_extra_pic}
              onChange={v => set('express_surcharge_per_extra_pic', v)}
            />
          </div>
        </div>

        <div>
          <h3 className="font-semibold text-slate-700 mb-4 pb-2 border-b border-slate-100">Slow Production Surcharge Pics</h3>
          <div className="grid grid-cols-2 gap-4">
            <Field
              label="Threshold (pics)"
              note="Surcharge applies when Final PPC exceeds this"
              value={form.slow_production_surcharge_pics}
              onChange={v => set('slow_production_surcharge_pics', v)}
            />
          </div>
        </div>

        <div>
          <h3 className="font-semibold text-slate-700 mb-4 pb-2 border-b border-slate-100">Depreciation (₹)</h3>
          <div className="grid grid-cols-2 gap-4">
            <Field
              label="Regular"
              value={form.depreciation}
              onChange={v => set('depreciation', v)}
            />
            <Field
              label="Express"
              value={form.express_depreciation}
              onChange={v => set('express_depreciation', v)}
            />
          </div>
        </div>

        <div>
          <h3 className="font-semibold text-slate-700 mb-4 pb-2 border-b border-slate-100">Interest on T/Loan (₹)</h3>
          <div className="grid grid-cols-2 gap-4">
            <Field
              label="Amount"
              value={form.interest_on_loan}
              onChange={v => set('interest_on_loan', v)}
            />
          </div>
        </div>
      </div>
    </div>
  );
}
