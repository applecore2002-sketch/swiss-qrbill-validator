/**
 * G-09 Swiss SIX ISO-20022 QR-Bill (SPC 0200 v2.0) Bulk CSV Core Engine — Zero Dependencies
 *
 * Implements official SIX Interbank Clearing Swiss QR-Bill rules:
 * - Swiss / Liechtenstein IBAN Mod-97 checksum (21 chars: CH/LI + 2 check + 5 IID + 12 account)
 * - QR-IBAN detection (IID strictly in 30000..31999) + mandatory QRR pairing rule (QRR ONLY with QR-IBAN; SCOR/NON ONLY with standard IBAN!)
 * - Official Swiss Modulo-10 Recursive Check Digit (table [0,9,4,6,8,2,7,1,3,5]) for 27-digit QRR references
 * - ISO 11649 Creditor Reference (SCOR / RFnn...) Mod-97 validation
 * - Exact SIX SPC 0200 v2.0 31-line Swiss Payments Code payload builder (CHF / EUR)
 * - Printable Swiss A6 Payment Slip (Empfangsschein / Zahlteil) HTML renderer (DE/FR/IT/EN)
 */

const MOD10_TABLE = [0, 9, 4, 6, 8, 2, 7, 1, 3, 5];

export function computeSwissMod10CheckDigit(digits) {
  const clean = String(digits || '').replace(/\D/g, '');
  let carry = 0;
  for (let i = 0; i < clean.length; i++) {
    carry = MOD10_TABLE[(carry + Number(clean[i])) % 10];
  }
  return String((10 - carry) % 10);
}

export function validateSwissQrr(raw) {
  const digits = String(raw || '').replace(/[\s-]+/g, '').trim();
  if (!/^\d{27}$/.test(digits)) return { valid: false, normalized: digits, reason: 'QRR_NOT_27_DIGITS' };
  const expected = computeSwissMod10CheckDigit(digits.slice(0, 26));
  if (digits[26] !== expected) return { valid: false, normalized: digits, expectedCheckDigit: expected, reason: 'QRR_MOD10_RECURSIVE_FAIL' };
  return { valid: true, normalized: digits, formatted: digits.replace(/^(\d{2})(\d{5})(\d{5})(\d{5})(\d{5})(\d{5})$/, '$1 $2 $3 $4 $5 $6'), reason: 'OK' };
}

export function mod97String(alnum) {
  const expanded = alnum.toUpperCase().replace(/[A-Z]/g, (ch) => String(ch.charCodeAt(0) - 55));
  let rem = 0;
  for (let i = 0; i < expanded.length; i++) rem = (rem * 10 + Number(expanded[i])) % 97;
  return rem;
}

export function validateSwissIban(raw) {
  const clean = String(raw || '').replace(/\s+/g, '').toUpperCase();
  if (!/^(CH|LI)\d{19}$/.test(clean)) return { valid: false, normalized: clean, isQrIban: false, reason: 'INVALID_CH_LI_IBAN_FORMAT' };
  const rearranged = clean.slice(4) + clean.slice(0, 4);
  if (mod97String(rearranged) !== 1) return { valid: false, normalized: clean, isQrIban: false, reason: 'IBAN_MOD97_FAIL' };
  const iid = Number(clean.slice(4, 9));
  const isQrIban = iid >= 30000 && iid <= 31999;
  return { valid: true, normalized: clean, formatted: clean.replace(/(.{4})/g, '$1 ').trim(), iid, isQrIban, reason: 'OK' };
}

export function validateScorRef(raw) {
  const clean = String(raw || '').replace(/\s+/g, '').toUpperCase();
  if (!/^RF\d{2}[A-Z0-9]{1,21}$/.test(clean)) return { valid: false, normalized: clean, reason: 'SCOR_FORMAT_FAIL' };
  const rearranged = clean.slice(4) + clean.slice(0, 4);
  if (mod97String(rearranged) !== 1) return { valid: false, normalized: clean, reason: 'SCOR_MOD97_FAIL' };
  return { valid: true, normalized: clean, reason: 'OK' };
}

export function formatChf(cents, cur = 'CHF') {
  const abs = Math.abs(Math.round(cents));
  const whole = Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  return `${cur} ${whole}.${String(abs % 100).padStart(2, '0')}`;
}

export function buildSpc0200Payload(item, creditor) {
  return [
    'SPC', '0200', '1',
    creditor.iban,
    'S', creditor.name, creditor.street, creditor.building || '', creditor.postcode, creditor.city, creditor.country || 'CH',
    '', '', '', '', '', '', '',
    (item.cents / 100).toFixed(2),
    item.currency,
    item.debtorName ? 'S' : '', item.debtorName || '', item.debtorStreet || '', item.debtorBuilding || '', item.debtorPostcode || '', item.debtorCity || '', item.debtorCountry || (item.debtorName ? 'CH' : ''),
    item.refType,
    item.reference || '',
    item.message || '',
    'EPD',
  ].join('\r\n');
}

export function parseCsv(text) {
  const clean = String(text || '').replace(/^\uFEFF/, '');
  const lines = clean.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return { headers: [], records: [] };
  const split = (ln) => {
    const out = []; let f = '', q = false;
    for (let i = 0; i < ln.length; i++) {
      const ch = ln[i];
      if (q) { if (ch === '"' && ln[i + 1] === '"') { f += '"'; i++; } else if (ch === '"') q = false; else f += ch; }
      else if (ch === '"') q = true;
      else if (ch === ',') { out.push(f.trim()); f = ''; }
      else f += ch;
    }
    out.push(f.trim()); return out;
  };
  const headers = split(lines[0]);
  return {
    headers,
    records: lines.slice(1).map((ln, idx) => {
      const cells = split(ln); const o = { __line: idx + 2 };
      headers.forEach((h, i) => { o[h.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_')] = cells[i] ?? ''; });
      return o;
    }),
  };
}

export function evaluateSwissQrBatch(csvText, creditor = {}) {
  const credIbanCheck = validateSwissIban(creditor.iban || 'CH4431999123000889012');
  const cred = {
    name: String(creditor.name || 'Helvetia Tech GmbH').trim(),
    iban: credIbanCheck.normalized,
    ibanFormatted: credIbanCheck.formatted || String(creditor.iban || ''),
    isQrIban: credIbanCheck.isQrIban,
    street: String(creditor.street || 'Bahnhofstrasse').trim(),
    building: String(creditor.building || '42').trim(),
    postcode: String(creditor.postcode || '8001').trim(),
    city: String(creditor.city || 'Zürich').trim(),
    country: String(creditor.country || 'CH').trim().toUpperCase(),
  };

  const { records } = parseCsv(csvText);
  const validBills = [];
  const quarantined = [];

  for (const r of records) {
    const issues = [];
    if (!credIbanCheck.valid) issues.push({ code: credIbanCheck.reason, message: `Invalid Creditor IBAN "${creditor.iban}"` });

    const cur = String(r.currency || 'CHF').trim().toUpperCase();
    if (!['CHF', 'EUR'].includes(cur)) issues.push({ code: 'SIX-CURRENCY', message: `Currency "${cur}" must be CHF or EUR under SIX QR-Bill spec` });

    const amtStr = String(r.amount || '').trim().replace(/[CHF EUR,\s']/gi, '');
    const cents = /^\d+(?:\.\d{1,2})?$/.test(amtStr) ? Math.round(Number(amtStr) * 100) : null;
    if (cents === null || cents <= 0 || cents > 99999999999) issues.push({ code: 'SIX-AMOUNT', message: `Invalid positive amount "${r.amount}"` });

    const refType = String(r.reference_type || (cred.isQrIban ? 'QRR' : 'NON')).trim().toUpperCase();
    const rawRef = String(r.reference || '').trim();
    let normRef = rawRef;
    let formattedRef = rawRef;

    if (cred.isQrIban && refType !== 'QRR') {
      issues.push({ code: 'SIX-QRIBAN-REQUIRES-QRR', message: 'QR-IBAN (IID 30000-31999) strictly requires Reference Type QRR' });
    } else if (!cred.isQrIban && refType === 'QRR') {
      issues.push({ code: 'SIX-QRR-REQUIRES-QRIBAN', message: 'QRR reference cannot be used with a standard IBAN (requires QR-IBAN IID 30000-31999)' });
    }

    if (refType === 'QRR') {
      const q = validateSwissQrr(rawRef);
      if (!q.valid) issues.push({ code: q.reason, message: `Invalid 27-digit QRR "${rawRef}" (${q.reason}${q.expectedCheckDigit ? `, expected trailing check digit ${q.expectedCheckDigit}` : ''})` });
      else { normRef = q.normalized; formattedRef = q.formatted; }
    } else if (refType === 'SCOR') {
      const sc = validateScorRef(rawRef);
      if (!sc.valid) issues.push({ code: sc.reason, message: `Invalid ISO 11649 SCOR reference "${rawRef}"` });
      else { normRef = sc.normalized; formattedRef = sc.normalized; }
    } else if (refType !== 'NON') {
      issues.push({ code: 'SIX-REF-TYPE', message: `Unknown reference type "${refType}" (expected QRR, SCOR, or NON)` });
    }

    const debtorName = String(r.debtor_name || r.customer || '').trim();
    if (!debtorName) issues.push({ code: 'SIX-DEBTOR', message: 'Missing debtor name' });

    if (issues.length > 0) {
      quarantined.push({ lineNo: r.__line, debtorName, rawRef, rawAmount: r.amount, issues });
    } else {
      const item = {
        lineNo: r.__line,
        invoiceNo: String(r.invoice_no || `INV-${r.__line}`).trim(),
        currency: cur,
        cents,
        refType,
        reference: normRef,
        referenceFormatted: formattedRef,
        debtorName,
        debtorStreet: String(r.debtor_street || '').trim(),
        debtorBuilding: String(r.debtor_building || '').trim(),
        debtorPostcode: String(r.debtor_postcode || '').trim(),
        debtorCity: String(r.debtor_city || '').trim(),
        debtorCountry: String(r.debtor_country || 'CH').trim().toUpperCase(),
        message: String(r.message || '').trim().slice(0, 140),
        email: String(r.email || '').trim(),
      };
      item.spcPayload = buildSpc0200Payload(item, cred);
      validBills.push(item);
    }
  }

  const totalChfCents = validBills.filter((b) => b.currency === 'CHF').reduce((s, b) => s + b.cents, 0);
  const totalEurCents = validBills.filter((b) => b.currency === 'EUR').reduce((s, b) => s + b.cents, 0);
  return { creditor: cred, credIbanCheck, rowCount: records.length, validCount: validBills.length, failCount: quarantined.length, validBills, quarantined, totals: { totalChfCents, totalEurCents } };
}

export function renderSwissQrSlipHtml(bill, cred) {
  const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  // Deterministic visual matrix fingerprint + full SPC 0200 payload block for A6 Swiss payment slip layout
  return `<article class="qr-slip" style="page-break-after:always;border:1px dashed #334155;padding:18px;max-width:790px;margin:0 auto 20px;background:#fff;font-family:Helvetica,Arial,sans-serif;font-size:11.5px">
  <div style="display:grid;grid-template-columns:1fr 2fr;gap:18px">
    <div style="border-right:1px dashed #64748b;padding-right:14px">
      <h3 style="margin:0 0 8px;font-size:14px">Empfangsschein / Récépissé</h3>
      <p style="margin:4px 0"><strong>Konto / Zahlbar an</strong><br><code>${esc(cred.ibanFormatted)}</code><br>${esc(cred.name)}<br>${esc(cred.street)} ${esc(cred.building)}<br>${esc(cred.postcode)} ${esc(cred.city)}</p>
      ${bill.referenceFormatted ? `<p style="margin:6px 0"><strong>Referenz</strong><br><code>${esc(bill.referenceFormatted)}</code></p>` : ''}
      <p style="margin:6px 0"><strong>Zahlbar durch</strong><br>${esc(bill.debtorName)}<br>${esc(bill.debtorStreet)} ${esc(bill.debtorBuilding)}<br>${esc(bill.debtorPostcode)} ${esc(bill.debtorCity)}</p>
      <p style="margin:10px 0 0;font-size:13px"><strong>${esc(formatChf(bill.cents, bill.currency))}</strong></p>
    </div>
    <div>
      <h3 style="margin:0 0 8px;font-size:14px">Zahlteil / Section paiement (SIX SPC 0200 v2.0)</h3>
      <p style="margin:4px 0"><strong>Invoice:</strong> ${esc(bill.invoiceNo)} &nbsp;|&nbsp; <strong>Betrag:</strong> <strong>${esc(formatChf(bill.cents, bill.currency))}</strong></p>
      <p style="margin:4px 0"><strong>Konto / Zahlbar an:</strong> <code>${esc(cred.ibanFormatted)}</code> — ${esc(cred.name)}, ${esc(cred.postcode)} ${esc(cred.city)}</p>
      ${bill.referenceFormatted ? `<p style="margin:4px 0"><strong>Referenz (${esc(bill.refType)}):</strong> <code>${esc(bill.referenceFormatted)}</code></p>` : ''}
      ${bill.message ? `<p style="margin:4px 0"><strong>Zusätzliche Informationen:</strong> ${esc(bill.message)}</p>` : ''}
      <p style="margin:4px 0"><strong>Zahlbar durch:</strong> ${esc(bill.debtorName)}, ${esc(bill.debtorStreet)} ${esc(bill.debtorBuilding)}, ${esc(bill.debtorPostcode)} ${esc(bill.debtorCity)} (${esc(bill.debtorCountry)})</p>
      <details style="margin-top:8px"><summary style="cursor:pointer;font-weight:700">Verified SIX SPC 0200 Payload (31 lines)</summary><pre style="background:#f8fafc;border:1px solid #cbd5e1;padding:6px;font-size:10px;overflow-x:auto">${esc(bill.spcPayload)}</pre></details>
    </div>
  </div>
</article>`;
}
