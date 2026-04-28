import React from 'react';
import ReactDOM from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { Toaster } from 'react-hot-toast';
import App from './App.jsx';
import './index.css';

ReactDOM.createRoot(document.getElementById('root')).render(
  <BrowserRouter>
    <App />
    <Toaster
      position="top-right"
      toastOptions={{
        duration: 3000,
        style: { fontFamily: '"DM Sans", sans-serif', fontSize: '14px' },
        success: { style: { background: '#F0FDFA', border: '1px solid #0D9488', color: '#0F172A' } },
        error: { style: { background: '#FEF2F2', border: '1px solid #EF4444', color: '#0F172A' } },
      }}
    />
  </BrowserRouter>
);
