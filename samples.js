// Ready-made inputs that show the empty, wrong and very long states.
export const samples = {
  empty: () => JSON.stringify({ company: 'New Venture Private Limited', filings: [] }),
  broken: () => '{ "company": "Half a file Private Limited", "filings": [ {"id": "S1", "form": "Acc',
  messy: () => JSON.stringify({
    company: 'Mixed Rows Private Limited',
    filings: [
      { id: 'M1', form: 'Incorporation', filed: '2019-04-02', directors: ['A. Kumar'], capital_inr: 100000 },
      { id: 'M2', form: 'Accounts', filed: '2020-10-20', financial_year: '2019-20', unit: 'lakhs', revenue: 40, profit: 2 },
      { id: 'M3', form: 'Accounts', filed: '2021-10-20', financial_year: '2020-21', unit: 'lakhs', revenue: 'forty-six', profit: 3 },
      { id: 'M4', form: 'Accounts', filed: '2022-10-20', financial_year: '2021-22', revenue: 52, profit: 4 },
      { id: 'M5', form: 'Director joined', filed: '31/02/2022', name: 'B. Das' },
      null,
      { id: 'M6', form: 'Accounts', filed: '2023-10-20', financial_year: '2022-23', unit: 'lakhs', revenue: 61, profit: -5 },
    ],
  }),
  long: () => {
    const filings = [{ id: 'L1', form: 'Incorporation', filed: '1965-04-01', directors: ['Director 1', 'Director 2'], capital_inr: 100000 }];
    let id = 2;
    for (let y = 1965; y < 2025; y++) {
      const fy = `${y}-${String((y + 1) % 100).padStart(2, '0')}`;
      const revenue = Math.round(20 * 1.12 ** (y - 1965) * (1 + 0.15 * Math.sin(y)) * 10) / 10;
      filings.push({ id: `L${id++}`, form: 'Accounts', filed: `${y + 1}-10-20`, financial_year: fy, unit: 'lakhs', revenue, profit: Math.round(revenue * 0.09 * Math.cos(y / 3) * 10) / 10 });
      filings.push({ id: `L${id++}`, form: 'Annual return', filed: `${y + 1}-11-20`, financial_year: fy, shareholders: 2 + Math.floor((y - 1965) / 6) });
      for (let k = 0; k < 6; k++) filings.push({ id: `L${id++}`, form: k % 2 ? 'Director joined' : 'Director left', filed: `${y + 1}-12-${10 + k}`, name: `Director ${k % 2 ? id : id - 7}` });
    }
    return JSON.stringify({ company: 'The Great Eastern and Western Consolidated Packaging, Printing, Paperboard, Logistics and General Trading Company of India Private Limited', filings });
  },
};
