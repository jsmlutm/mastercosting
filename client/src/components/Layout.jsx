import React, { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { fetchYarns } from '../api/yarns.js';
import { fetchFinishings } from '../api/finishings.js';
import { fetchCostings } from '../api/costings.js';
import { fetchVelvetCostings } from '../api/velvetCostings.js';
import { fetchStructures } from '../api/structures.js';
import ImportModal from './ImportModal.jsx';

const NavItem = ({ to, icon, label, count, activeCheck }) => {
  const location = useLocation();
  const isActive = activeCheck
    ? activeCheck(location)
    : location.pathname === to || location.pathname.startsWith(to + '/');
  return (
    <Link
      to={to}
      className={`flex items-center gap-3 px-4 py-2.5 rounded-lg mx-2 text-sm font-medium transition-all duration-150 ${
        isActive ? 'bg-teal-600 text-white shadow-sm' : 'text-slate-300 hover:bg-navy-800 hover:text-white'
      }`}
    >
      <span className="text-lg">{icon}</span>
      <span className="flex-1">{label}</span>
      {count != null && (
        <span className="bg-white/20 text-white text-xs rounded-full px-2 py-0.5 font-mono">
          {count}
        </span>
      )}
    </Link>
  );
};

export default function Layout({ children }) {
  const [counts, setCounts] = useState({ costings: 0, velvetCostings: 0, yarns: 0, finishings: 0, structures: 0 });
  const [showImport, setShowImport] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    Promise.all([fetchCostings(), fetchVelvetCostings(), fetchYarns(), fetchFinishings(), fetchStructures()])
      .then(([c, vc, y, f, s]) => setCounts({ costings: c.length, velvetCostings: vc.length, yarns: y.length, finishings: f.length, structures: s.length }))
      .catch(() => {});
  }, [refreshKey]);

  const today = new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });

  return (
    <div className="flex h-screen overflow-hidden">
      {/* Sidebar */}
      <aside className="w-60 bg-navy-900 flex flex-col flex-shrink-0" style={{ backgroundColor: '#0F172A' }}>
        {/* Logo */}
        <div className="px-6 py-5 border-b border-white/10">
          <h1 className="text-white font-bold text-xl tracking-tight">JSML Costing</h1>
          <p className="text-slate-400 text-xs mt-0.5">Fabric Cost Management</p>
        </div>

        {/* Nav */}
        <nav className="flex-1 py-4 space-y-1">
          <NavItem to="/" icon="⊞" label="Dashboard" />
          <NavItem to="/structures" icon="🧮" label="Structure Calculator" count={counts.structures} />
          <NavItem to="/costings" icon="📋" label="All Costings" count={counts.costings + counts.velvetCostings} />
          <div className="mx-4 my-2 border-t border-white/10" />
          <div className="px-4 py-1">
            <p className="text-slate-500 text-xs uppercase tracking-wider font-medium">Masters</p>
          </div>
          <NavItem to="/yarns" icon="🧵" label="Yarn Master" count={counts.yarns} />
          <NavItem to="/finishings" icon="✨" label="Finishing Master" count={counts.finishings} />
          <NavItem to="/personnel" icon="👥" label="Designer Details" />
          <NavItem to="/fabric-types" icon="🧶" label="Fabric Type Master" />
          <div className="mx-4 my-2 border-t border-white/10" />
          <div className="px-4 py-1">
            <p className="text-slate-500 text-xs uppercase tracking-wider font-medium">Config</p>
          </div>
          <NavItem to="/masters" icon="⚙️" label="Master Settings" />
        </nav>

        {/* Import */}
        <div className="p-4 border-t border-white/10">
          <button
            onClick={() => setShowImport(true)}
            className="w-full flex items-center gap-2 px-3 py-2.5 rounded-lg text-slate-300 hover:bg-white/10 hover:text-white text-sm font-medium transition-all"
          >
            <span>📥</span> Import Data
          </button>
        </div>
      </aside>

      {/* Main */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Top bar */}
        <header className="bg-white border-b border-slate-100 px-6 py-3 flex items-center justify-between flex-shrink-0">
          <div />
          <div className="flex items-center gap-4">
            <span className="text-sm text-slate-400">{today}</span>
          </div>
        </header>

        {/* Content */}
        <main className="flex-1 overflow-auto p-6 bg-slate-50">
          {children}
        </main>
      </div>

      {showImport && (
        <ImportModal
          onClose={() => { setShowImport(false); setRefreshKey(k => k + 1); }}
        />
      )}
    </div>
  );
}
