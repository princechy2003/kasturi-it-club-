import * as XLSX from 'xlsx';

// Read a Google Form responses export (.xlsx, .xls, .csv, .tsv) and return
// the attendee rows: name, email and member ID, taken from whatever columns
// the form used.
export function parseAttendanceFile(buffer, filename) {
  const all = sheetRows(buffer, filename);
  const headerIndex = all.findIndex((row) => Array.isArray(row) && row.some((c) => String(c ?? '').trim() !== ''));
  if (headerIndex < 0) return { columns: {}, rows: [] };

  const headers = (all[headerIndex] || []).map((h) => String(h ?? '').trim());
  const normalized = headers.map(normalize);
  const emailIdx = normalized.findIndex((h) => h.includes('email'));
  const memberIdx = normalized.findIndex(
    (h) => h.replace(/\s/g, '') === 'memberid' || h === 'member id' || h === 'kitc id'
  );
  let nameIdx = normalized.findIndex((h) =>
    ['name', 'full name', 'your name', 'student name', 'participant name', 'name of the student'].includes(h)
  );
  if (nameIdx < 0) {
    nameIdx = normalized.findIndex(
      (h) =>
        h.includes('name') &&
        !/(team|event|club|category|session|workshop|topic|college|department|year|semester|section)/.test(h)
    );
  }

  const rows = [];
  for (let i = headerIndex + 1; i < all.length; i++) {
    const row = all[i] || [];
    const cell = (idx) => (idx >= 0 ? String(row[idx] ?? '').trim() : '');
    const email = cell(emailIdx).toLowerCase();
    const name = cell(nameIdx);
    const memberId = cell(memberIdx);
    if (!email && !name && !memberId) continue;
    rows.push({ email, name, member_id: memberId });
  }

  return {
    columns: {
      name: nameIdx >= 0 ? headers[nameIdx] : null,
      email: emailIdx >= 0 ? headers[emailIdx] : null,
      member_id: memberIdx >= 0 ? headers[memberIdx] : null,
    },
    rows,
  };
}

// Match form rows to platform members. Email wins, then member ID, then full
// name. Each member is returned once, even if the form was sent more than once.
export function matchAttendees(records, members) {
  const emailMap = new Map();
  const memberMap = new Map();
  const nameMap = new Map();
  for (const m of members) {
    if (m.email) emailMap.set(String(m.email).trim().toLowerCase(), m.user_id);
    if (m.member_id) memberMap.set(normalize(m.member_id).replace(/\s/g, ''), m.user_id);
    if (m.full_name) nameMap.set(normalize(m.full_name), m.user_id);
  }

  const matched = [];
  const seen = new Set();
  const unmatched = [];
  for (const r of records) {
    let userId = null;
    if (r.email && emailMap.has(r.email)) userId = emailMap.get(r.email);
    if (userId == null && r.member_id) {
      const key = normalize(r.member_id).replace(/\s/g, '');
      if (key && memberMap.has(key)) userId = memberMap.get(key);
    }
    if (userId == null && r.name && nameMap.has(normalize(r.name))) userId = nameMap.get(normalize(r.name));
    if (userId == null) {
      unmatched.push({ name: r.name || null, email: r.email || null, member_id: r.member_id || null });
    } else if (!seen.has(userId)) {
      seen.add(userId);
      matched.push({ user_id: userId, ...r });
    }
  }
  return { matched, unmatched };
}

function normalize(value) {
  return String(value ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function sheetRows(buffer, filename) {
  const lower = String(filename || '').toLowerCase();
  if (lower.endsWith('.csv') || lower.endsWith('.tsv') || lower.endsWith('.txt')) {
    const text = buffer.toString('utf8').replace(/^\uFEFF/, '');
    return splitCsv(text, lower.endsWith('.tsv') ? '\t' : ',');
  }
  const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: true });
  const sheet = workbook.Sheets[workbook.SheetNames[0]];
  if (!sheet) return [];
  return XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: false });
}

function splitCsv(text, delimiter) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(field);
      field = '';
      rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }
  if (field.length || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}
