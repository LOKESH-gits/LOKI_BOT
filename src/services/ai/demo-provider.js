'use strict';
// Local DEMO provider: wraps the rule-based engine shared with the static website. Never pretends to be a live AI.
const Demo = require('../../../public/js/demo-engine.js');
const { HttpError } = require('../../http-utils');

function run(kind, payload) {
  try {
    return Demo.run(kind, payload);
  } catch (e) {
    if (e && e.code) throw new HttpError(422, e.message, e.code);
    throw e;
  }
}
module.exports = { run, name: 'demo' };
