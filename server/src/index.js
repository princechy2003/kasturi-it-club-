import dotenv from 'dotenv';
dotenv.config();

import app from './app.js';

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => {
  console.log(`Kasturi IT Club Platform API listening on http://localhost:${PORT}`);
});
