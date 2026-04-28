import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';
import { fetchCostings, deleteCosting, fetchStalePriceCostings } from '../api/costings.js';
import { fetchVelvetStalePriceCostings } from '../api/velvetCostings.js';
import { fetchYarns } from '../api/yarns.js';
import { fetchFinishings } from '../api/finishings.js';
import { formatINR } from '../utils/costingCalculator.js';

function StatCard({ label, value, icon, color }) {
  return (
    <div className="card flex items-center gap-4">
      <div className={`w-12 h-12 rounded-xl flex items-center justify-center text-2xl ${color}`}>
        {icon}
      </div>
      <div>
        <p className="text-slate-500 text-sm">{label}</p>
        <p className="text-2xl font-bold text-slate-800 font-mono">{value}</p>
      </div>
    </div>
  );
}

function Skeleton() {
  return (
    <div className="animate-pulse">
      <div className="h-4 bg-slate-200 rounded w-3/4 mb-2" />
      <div className="h-4 bg-slate-200 rounded w-1/2" />
    </div>
  );
}

export default function Dashboard() {
  const navigate = useNavigate();
  const [costings, setCostings] = useState([]);
  const [yarns, setYarns] = useState([]);
  const [finishings, setFinishings] = useState([]);
  const [staleCostings, setStaleCostings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showTypeModal, setShowTypeModal] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const [c, y, f, s, sv] = await Promise.all([fetchCostings(), fetchYarns(), fetchFinishings(), fetchStalePriceCostings(), fetchVelvetStalePriceCostings()]);
      setCostings(c);
      setYarns(y);
      setFinishings(f);
      setStaleCostings([...s, ...sv]);
    } catch (e) {
      toast.error('Failed to load data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, []);

  const handleDelete = async (id, code) => {
    if (!window.confirm(`Delete costing "${code}"? This cannot be undone.`)) return;
    try {
      await deleteCosting(id);
      toast.success('Costing deleted');
      load();
    } catch (e) {
      toast.error(e.message);
    }
  };

  const recent = costings.slice(0, 10);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold text-slate-800">Dashboard</h2>
        <p className="text-slate-500 text-sm mt-1">Overview of your fabric costings</p>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-3 gap-4">
        <StatCard label="Total Costings" value={loading ? '—' : costings.length} icon="📋" color="bg-teal-50 text-teal-600" />
        <StatCard label="Total Yarns" value={loading ? '—' : yarns.length} icon="🧵" color="bg-blue-50 text-blue-600" />
        <StatCard label="Finishing Processes" value={loading ? '—' : finishings.length} icon="✨" color="bg-purple-50 text-purple-600" />
      </div>

      {/* Price Change Notification */}
      {!loading && staleCostings.length > 0 && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 px-5 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="text-amber-500 text-xl">⚠</span>
            <div>
              <p className="font-semibold text-amber-800 text-sm">
                {staleCostings.length} {staleCostings.length === 1 ? 'costing has' : 'costings have'} yarn price changes since last update
              </p>
              <p className="text-amber-600 text-xs mt-0.5">
                {staleCostings.map(c => c.design_code).join(', ')}
              </p>
            </div>
          </div>
          <button
            onClick={() => navigate('/costings?stale=1')}
            className="text-amber-700 border border-amber-400 bg-white hover:bg-amber-50 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors"
          >
            View All Costings
          </button>
        </div>
      )}

      {/* New Costing CTA */}
      <div className="card bg-gradient-to-r from-teal-600 to-teal-500 text-white border-0">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="font-semibold text-lg">Create a New Costing</h3>
            <p className="text-teal-100 text-sm mt-1">Calculate fabric costs with yarn and finishing details</p>
          </div>
          <button
            onClick={() => setShowTypeModal(true)}
            className="bg-white text-teal-600 font-semibold px-5 py-2.5 rounded-lg hover:bg-teal-50 transition-colors"
          >
            + New Costing
          </button>
        </div>
      </div>

      {/* Recent Costings */}
      <div className="card p-0 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <h3 className="font-semibold text-slate-800">Recent Costings</h3>
          <span className="text-sm text-slate-400">{costings.length} total</span>
        </div>

        {loading ? (
          <div className="p-6 space-y-3">
            {[...Array(5)].map((_, i) => <Skeleton key={i} />)}
          </div>
        ) : recent.length === 0 ? (
          <div className="p-12 text-center text-slate-400">
            <p className="text-4xl mb-3">📋</p>
            <p className="font-medium">No costings yet</p>
            <p className="text-sm mt-1">Create your first costing to get started</p>
          </div>
        ) : (
          <table className="w-full">
            <thead>
              <tr>
                <th className="table-th">Design Code</th>
                <th className="table-th">Design Name</th>
                <th className="table-th">Date</th>
                <th className="table-th text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {recent.map((c) => (
                <tr key={c.id} className="hover:bg-slate-50 transition-colors">
                  <td className="table-td font-mono font-medium text-teal-700">{c.design_code}</td>
                  <td className="table-td text-slate-600">{c.design_name || '—'}</td>
                  <td className="table-td text-slate-400 text-xs">
                    {new Date(c.created_at).toLocaleDateString('en-IN')}
                  </td>
                  <td className="table-td text-right">
                    <div className="flex items-center justify-end gap-2">
                      <button
                        onClick={() => navigate(`/costings/${c.id}`)}
                        className="text-teal-600 hover:text-teal-700 text-sm font-medium"
                      >View</button>
                      <button
                        onClick={() => navigate(`/costings/${c.id}/edit`)}
                        className="text-slate-600 hover:text-slate-700 text-sm font-medium"
                      >Edit</button>
                      <button
                        onClick={() => handleDelete(c.id, c.design_code)}
                        className="text-red-500 hover:text-red-600 text-sm font-medium"
                      >Delete</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {showTypeModal && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50" onClick={() => setShowTypeModal(false)}>
          <div className="bg-white rounded-xl shadow-xl p-8 w-80 flex flex-col gap-4" onClick={e => e.stopPropagation()}>
            <h3 className="text-lg font-semibold text-slate-800 text-center">Select Costing Type</h3>
            <button
              className="btn-primary w-full py-3 text-base"
              onClick={() => { setShowTypeModal(false); navigate('/costings/new'); }}
            >
              Dobby / Jacquard Costing
            </button>
            <button
              className="w-full py-3 text-base rounded-lg border border-amber-400 bg-amber-50 text-amber-800 font-semibold hover:bg-amber-100 transition-colors"
              onClick={() => { setShowTypeModal(false); navigate('/velvet-costings/new'); }}
            >
              Velvet Costing
            </button>
            <button className="text-sm text-slate-400 hover:text-slate-600 text-center" onClick={() => setShowTypeModal(false)}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
