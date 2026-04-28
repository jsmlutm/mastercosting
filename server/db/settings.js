const { getDb } = require('./database');

const get = () => {
  const db = getDb();
  return db.prepare(`SELECT * FROM app_settings WHERE id = 1`).get();
};

const update = (data) => {
  const db = getDb();
  const { surcharge_per_extra_pic, express_surcharge_per_extra_pic,
          slow_production_surcharge_pics, depreciation,
          express_depreciation, interest_on_loan } = data;
  db.prepare(`
    UPDATE app_settings SET
      surcharge_per_extra_pic = @surcharge_per_extra_pic,
      express_surcharge_per_extra_pic = @express_surcharge_per_extra_pic,
      slow_production_surcharge_pics = @slow_production_surcharge_pics,
      depreciation = @depreciation,
      express_depreciation = @express_depreciation,
      interest_on_loan = @interest_on_loan
    WHERE id = 1
  `).run({ surcharge_per_extra_pic, express_surcharge_per_extra_pic,
           slow_production_surcharge_pics, depreciation,
           express_depreciation, interest_on_loan });
  return get();
};

module.exports = { get, update };
