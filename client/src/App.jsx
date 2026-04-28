import React from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import Dashboard from './components/Dashboard.jsx';
import YarnList from './components/YarnList.jsx';
import FinishingList from './components/FinishingList.jsx';
import CostingForm from './components/CostingForm.jsx';
import CostingView from './components/CostingView.jsx';
import CostingsList from './components/CostingsList.jsx';
import MasterSettings from './components/MasterSettings.jsx';
import PersonnelMaster from './components/PersonnelMaster.jsx';
import FabricTypeMaster from './components/FabricTypeMaster.jsx';
import StructureList from './components/StructureList.jsx';
import StructureForm from './components/StructureForm.jsx';
import StructurePrintCards from './components/StructurePrintCards.jsx';
import VelvetCostingList from './components/VelvetCostingList.jsx';
import VelvetCostingForm from './components/VelvetCostingForm.jsx';
import VelvetStructureList from './components/VelvetStructureList.jsx';
import VelvetStructureForm from './components/VelvetStructureForm.jsx';

export default function App() {
  const location = useLocation();

  // Print card page renders without the app shell (no sidebar, no nav)
  if (location.pathname === '/structures/print-cards') {
    return <StructurePrintCards />;
  }

  return (
    <Layout>
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/structures" element={<StructureList />} />
        <Route path="/structures/new" element={<StructureForm />} />
        <Route path="/structures/:id/edit" element={<StructureForm />} />
        <Route path="/structures/:id" element={<StructureForm />} />
        <Route path="/velvet-structures" element={<VelvetStructureList />} />
        <Route path="/velvet-structures/new" element={<VelvetStructureForm />} />
        <Route path="/velvet-structures/:id/edit" element={<VelvetStructureForm />} />
        <Route path="/velvet-structures/:id" element={<VelvetStructureForm />} />
        <Route path="/velvet-costings" element={<VelvetCostingList />} />
        <Route path="/velvet-costings/new" element={<VelvetCostingForm />} />
        <Route path="/velvet-costings/:id/edit" element={<VelvetCostingForm />} />
        <Route path="/velvet-costings/:id" element={<VelvetCostingForm />} />
        <Route path="/costings" element={<CostingsList />} />
        <Route path="/costings/new" element={<CostingForm />} />
        <Route path="/costings/:id/edit" element={<CostingForm />} />
        <Route path="/costings/:id" element={<CostingView />} />
        <Route path="/yarns" element={<YarnList />} />
        <Route path="/finishings" element={<FinishingList />} />
        <Route path="/masters" element={<MasterSettings />} />
        <Route path="/personnel" element={<PersonnelMaster />} />
        <Route path="/fabric-types" element={<FabricTypeMaster />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Layout>
  );
}
