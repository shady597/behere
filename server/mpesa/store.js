'use strict';

/**
 * Tiny JSON-file payment store (single-process dev/small-prod).
 * Swap for Postgres/Supabase table `payments` when scaling: the server already
 * mirrors paid records into Supabase when SUPABASE_* service env vars are set.
 */
const fs = require('fs');
const path = require('path');

const storePath =
  process.env.PAYMENTS_STORE_PATH || path.join(__dirname, 'data', 'payments.json');

let records = new Map();

function load() {
  try {
    const raw = fs.readFileSync(storePath, 'utf8');
    const parsed = JSON.parse(raw);
    records = new Map(Object.entries(parsed));
  } catch {
    records = new Map();
  }
}

function save() {
  try {
    fs.mkdirSync(path.dirname(storePath), { recursive: true });
    const tmp = `${storePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(Object.fromEntries(records), null, 2));
    fs.renameSync(tmp, storePath);
  } catch (err) {
    console.error('payments store save failed:', err.message);
  }
}

load();

function createPending(record) {
  records.set(record.checkoutRequestId, { ...record, status: 'pending', createdAt: new Date().toISOString() });
  save();
  return records.get(record.checkoutRequestId);
}

function get(checkoutRequestId) {
  return records.get(checkoutRequestId) || null;
}

function update(checkoutRequestId, patch) {
  const current = records.get(checkoutRequestId);
  if (!current) return null;
  const next = { ...current, ...patch, updatedAt: new Date().toISOString() };
  records.set(checkoutRequestId, next);
  save();
  return next;
}

module.exports = { createPending, get, update };
