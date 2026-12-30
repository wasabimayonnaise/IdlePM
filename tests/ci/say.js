// What a GitHub job says at its page: annotations, which anyone can read without signing in, and the run's summary.
'use strict';
const fs = require('fs');
const esc = (t) => String(t).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
exports.notice = (title, text) => { if (process.env.GITHUB_ACTIONS) console.log('::notice title=' + title + '::' + esc(text)); };
exports.error = (title, text) => { if (process.env.GITHUB_ACTIONS) console.log('::error title=' + title + '::' + esc(text)); };
exports.summary = (text) => { if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, text + '\n'); };
