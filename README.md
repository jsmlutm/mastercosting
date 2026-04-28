# JSML Costing App

Fabric cost management application for JSML textile company. Runs locally on an office network.

## Setup

### Prerequisites
- Node.js 18+ installed

### Install Dependencies

```bash
cd jsml-costing-app
npm install
npm install --prefix client
```

## Running the App

```bash
npm run dev
```

This starts:
- **Backend API** on `http://localhost:3001`
- **Frontend** on `http://localhost:5173`

Open your browser to `http://localhost:5173`

## First Run

On first run, the database will be empty. Use the **Import Data** button in the sidebar to import yarns and finishing processes from your Excel file.

## Accessing from Other Computers on the Network

1. Find your computer's IP address:
   - Windows: Open Command Prompt, type `ipconfig`, look for "IPv4 Address"
   - Example: `192.168.1.100`

2. Share this URL with colleagues: `http://192.168.1.100:5173`

3. Make sure Windows Firewall allows port 5173 (or temporarily disable it on the office network)

## Database Backup

The database is a single file at:
```
jsml-costing-app/data/jsml_costing.db
```

To back up: simply copy this file to a safe location.

To restore: replace the file with your backup copy (stop the app first).

## Features

- **Yarn Management**: Add, edit, delete yarns with SAP codes, costs, dyeing costs
- **Finishing Processes**: Manage finishing process costs
- **Fabric Costings**: Create detailed fabric costings with yarn and finishing lines
- **Auto-calculation**: All costs calculated in real-time as you type
- **Regular & Express costing**: Side-by-side comparison
- **Import from Excel**: Import yarns and finishing processes from your existing Excel file
- **Print**: Print-ready costing sheets
- **Duplicate**: Clone any costing to use as a template
- **Auto-save draft**: New costings are auto-saved to browser every 30 seconds

## Keyboard Shortcuts

- `Ctrl+S` — Save the costing form
