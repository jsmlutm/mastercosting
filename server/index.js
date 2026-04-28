const express = require('express');
const cors = require('cors');
const path = require('path');
const { initPromise } = require('./db/database');

const app = express();
const PORT = 3001;

app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true }));

// Routes
app.use('/api/yarns', require('./routes/yarns'));
app.use('/api/finishings', require('./routes/finishings'));
app.use('/api/costings', require('./routes/costings'));
app.use('/api/import', require('./routes/import'));
app.use('/api/settings', require('./routes/settings'));
app.use('/api/personnel', require('./routes/personnel'));
app.use('/api/structures', require('./routes/structures'));
app.use('/api/fabric-types', require('./routes/fabricTypes'));
app.use('/api/velvet-structures', require('./routes/velvetStructures'));
app.use('/api/velvet-costings', require('./routes/velvetCostings'));
app.use('/api/images', require('./routes/images'));

app.get('/api/health', (req, res) => res.json({ status: 'ok', time: new Date().toISOString() }));

initPromise.then(() => {
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`JSML Costing API running on http://0.0.0.0:${PORT}`);
  });
}).catch((err) => {
  console.error('Failed to initialize database:', err);
  process.exit(1);
});
