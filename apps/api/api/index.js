// Vercel function: every request (rewritten here by vercel.json) goes to the Nest app.
// Built by `pnpm turbo run build` before Vercel packages this function.
module.exports = require('../dist/serverless.js').default;
