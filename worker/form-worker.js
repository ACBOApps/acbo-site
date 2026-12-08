/*
 * ACBO – Φόρμα επικοινωνίας του site.
 * Cloudflare Worker: ελέγχει Turnstile, μπλοκάρει spam και στέλνει email στο info@acbo.gr μέσω Microsoft 365 (Graph).
 * Τα μυστικά (secrets) ΔΕΝ μπαίνουν ποτέ στον κώδικα ή στο GitHub: ορίζονται στο Cloudflare.
 */
const DEFAULT_ORIGINS = ['https://acbo.gr', 'https://www.acbo.gr', 'https://acboapps.github.io'];
const PHONES = 'Καλέστε μας: 210 49 49 109 / 2310 664 960.';

const json = (body, status, origin) => new Response(JSON.stringify(body), {
  status,
  headers: {
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
    ...(origin ? { 'Access-Control-Allow-Origin': origin, 'Vary': 'Origin' } : {}),
  },
});

const clean = (v, max = 200) => String(v ?? '').replace(/<[^>]*>/g, '').replace(/[\r\n]+/g, ' ').trim().slice(0, max);
const digits = (v) => String(v ?? '').replace(/\D/g, '');
const validEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v) && v.length <= 120;

/* Turnstile: δεκτό μόνο αν λύθηκε σε δικό μας site (hostname από τα επιτρεπόμενα origins). */
async function turnstileOk(env, token, ip, hosts) {
  const body = new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token || '' });
  if (ip) body.set('remoteip', ip);
  try {
    const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body });
    const d = await r.json();
    return !!d.success && hosts.includes(String(d.hostname || ''));
  } catch { return false; }
}

async function graphToken(env) {
  const tr = await fetch(`https://login.microsoftonline.com/${env.MS_TENANT_ID}/oauth2/v2.0/token`, {
    method: 'POST',
    body: new URLSearchParams({
      client_id: env.MS_CLIENT_ID, client_secret: env.MS_CLIENT_SECRET,
      scope: 'https://graph.microsoft.com/.default', grant_type: 'client_credentials',
    }),
  });
  const tok = tr.ok ? (await tr.json()).access_token : null;
  if (!tok) console.log('ACBO form: token', tr.status);
  return tok;
}

/* Ημερήσιος έλεγχος υγείας: ελέγχει κλειδιά, δικαίωμα και πολιτική της Microsoft ΧΩΡΙΣ να στείλει email.
   Στέλνει μήνυμα χωρίς παραλήπτη: αν η Microsoft απαντήσει «λάθος παραλήπτης» (400), η πρόσβαση είναι εντάξει.
   Αν απαντήσει 401/403, κάτι χάλασε (π.χ. έληξε το κλειδί ή άλλαξε η πολιτική). */
let lastHealth = null;
async function health(env) {
  if (lastHealth && Date.now() - lastHealth.t < 10 * 60 * 1000) return lastHealth.ok;
  let ok = false;
  try {
    const tok = await graphToken(env);
    if (tok) {
      const r = await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(env.MAIL_FROM)}/sendMail`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: { subject: 'health', body: { contentType: 'Text', content: '-' }, toRecipients: [] }, saveToSentItems: false }),
      });
      ok = r.status === 400;
      if (!ok) console.log('ACBO form: health', r.status, (await r.text()).slice(0, 300));
    }
  } catch (e) { console.log('ACBO form: health error', String(e)); }
  lastHealth = { t: Date.now(), ok };
  return ok;
}

async function graphSend(env, subject, text, replyTo, o = {}) {
  const tok = o.tok || await graphToken(env);
  if (!tok) return false;
  const message = {
    subject,
    body: { contentType: 'Text', content: text },
    toRecipients: [{ emailAddress: { address: o.to || env.MAIL_TO } }],
  };
  if (replyTo) message.replyTo = [{ emailAddress: { address: replyTo } }];
  const r = await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(o.from || env.MAIL_FROM)}/sendMail`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${tok}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, saveToSentItems: false }),
  });
  if (r.status !== 202) console.log('ACBO form: sendMail', r.status, (await r.text()).slice(0, 300));
  return r.status === 202;
}

/* Αυτόματη απάντηση στον επισκέπτη. Σταθερό κείμενο (καμία τιμή της φόρμας δεν μπαίνει μέσα), ώστε να μη χρησιμοποιηθεί
   η φόρμα για αποστολή δικού τους κειμένου σε τρίτους. Στέλνεται μόνο αφού περάσουν Turnstile, όριο αποστολών και
   η κανονική αποστολή στο γραφείο. Σφάλμα εδώ δεν επηρεάζει την επιτυχία της φόρμας. */
const AUTOREPLY_SUBJECT = 'Λάβαμε το μήνυμά σας – ACBO';
const AUTOREPLY_TEXT = `Ευχαριστούμε που επικοινωνήσατε μαζί μας. Λάβαμε το μήνυμά σας και θα σας απαντήσουμε το συντομότερο δυνατό.

Το παρόν μήνυμα στάλθηκε από αυτοματοποιημένη διεύθυνση (no-reply) και δεν παρακολουθείται.
Τα email επικοινωνίας θα τα βρείτε στην υπογραφή παρακάτω.

Με εκτίμηση
ACBO - Accounting & Bookkeeping

Τηλ. Αθήνας: 210 49 49 109 & 210 49 49 491
Τηλ. Θεσ/νίκης: 2310 664 960

Έδρα:  Ηπείρου 143 Κορυδαλλός – Αθήνα
Υπ/στημα:  Υδραγωγείου 4 Πολίχνη – Θεσσαλονίκη



Το περιεχόμενο αυτού του email είναι εμπιστευτικό και προορίζεται μόνο για τον παραλήπτη που καθορίζεται στο μήνυμα. Απαγορεύεται αυστηρά η κοινοποίηση οποιουδήποτε μέρους αυτού του μηνύματος με οποιονδήποτε τρίτο, χωρίς τη γραπτή συγκατάθεση του αποστολέα. Εάν λάβατε αυτό το μήνυμα κατά λάθος, απαντήστε σε αυτό το μήνυμα και ακολουθήστε τη διαγραφή του, ώστε να διασφαλίσουμε ότι δεν θα συμβεί τέτοιο λάθος στο μέλλον.

The content of this email is confidential and intended for the recipient specified in message only. It is strictly forbidden to share any part of this message with any third party, without a written consent of the sender. If you received this message by mistake, please reply to this message and follow with its deletion, so that we can ensure such a mistake does not occur in the future.`;
async function autoReply(env, to) {
  try {
    await graphSend(env, AUTOREPLY_SUBJECT, AUTOREPLY_TEXT, env.MAIL_TO, { from: env.MAIL_AUTOREPLY_FROM, to });
  } catch (e) { console.log('ACBO form: autoreply error', String(e)); }
}


// Ανοιχτά προγράμματα ΔΥΠΑ για τη σελίδα «Πιθανές επιδοτήσεις».
// Η ΔΥΠΑ δεν απαντά στους servers του GitHub, οπότε ο bot τα ζητά από εδώ.
// Διαβάζει ΜΟΝΟ τη σταθερή δημόσια σελίδα της ΔΥΠΑ (καμία διεύθυνση από τον χρήστη), κρατά τίτλο και σύνδεσμο, cache 3 ώρες.
const DYPA_URL = 'https://www.dypa.gov.gr/active-employment-policies';
const DYPA_RE = /<div class="prog"><div class="status (open|closed)[^"]*">[\s\S]*?<span class="name">([\s\S]*?)<\/span><a href="(https:\/\/www\.dypa\.gov\.gr\/active-employment-policies\/[^"\s<>]+)" class="progLink"/g;
const unesc = t => t.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
async function dypa(ctx) {
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const key = new Request('https://cache.acbo.local/dypa-v1');
  if (cache) { const hit = await cache.match(key); if (hit) return hit; }
  const items = [], seen = new Set();
  let pagesOk = 0;
  for (let pg = 1; pg <= 20; pg++) {
    let h;
    try {
      const r = await fetch(DYPA_URL + (pg > 1 ? '?page=' + pg : ''), { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ACBO-site/1.0; +https://www.acbo.gr)', 'Accept-Language': 'el-GR,el;q=0.9' } });
      if (!r.ok) break;
      h = await r.text();
    } catch { break; }
    const rows = [...h.matchAll(DYPA_RE)];
    const sig = rows.map(x => x[3]).join('|');
    if (!rows.length || seen.has(sig)) break;
    seen.add(sig); pagesOk++;
    for (const x of rows) if (x[1] === 'open') items.push({ title: unesc(x[2]).slice(0, 220), link: x[3] });
  }
  const ok = pagesOk > 0;
  const res = new Response(JSON.stringify({ ok, items }), { status: ok ? 200 : 502, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=10800', 'X-Content-Type-Options': 'nosniff' } });
  if (ok && cache) { const p = cache.put(key, res.clone()); if (ctx && ctx.waitUntil) ctx.waitUntil(p); else await p; }
  return res;
}

export default {
  async fetch(req, env, ctx) {
    const allowed = env.ALLOWED_ORIGINS ? env.ALLOWED_ORIGINS.split(',').map((s) => s.trim()) : DEFAULT_ORIGINS;
    const origin = req.headers.get('Origin') || '';
    const okOrigin = allowed.includes(origin) ? origin : '';

    if (req.method === 'GET' && new URL(req.url).pathname === '/dypa') {
      const r = await dypa(ctx);
      const h = new Headers(r.headers);
      if (okOrigin) { h.set('Access-Control-Allow-Origin', okOrigin); h.set('Vary', 'Origin'); }
      return new Response(r.body, { status: r.status, headers: h });
    }
    if (req.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: okOrigin ? {
        'Access-Control-Allow-Origin': okOrigin, 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Max-Age': '86400', 'Vary': 'Origin',
      } : {} });
    }
    if (req.method === 'GET' && new URL(req.url).pathname === '/health') {
      const ok = await health(env);
      return json({ ok }, ok ? 200 : 503, '');
    }
    if (req.method !== 'POST') return json({ ok: false, error: 'Μη αποδεκτό αίτημα.' }, 405, okOrigin);
    if (!okOrigin) return json({ ok: false, error: 'Μη αποδεκτό αίτημα.' }, 403, '');

    for (const k of ['TURNSTILE_SECRET', 'MAIL_TO', 'MAIL_FROM', 'MS_TENANT_ID', 'MS_CLIENT_ID', 'MS_CLIENT_SECRET']) {
      if (!env[k]) return json({ ok: false, error: `Η φόρμα δεν είναι ακόμη ενεργή. ${PHONES}` }, 503, okOrigin);
    }

    let f;
    try { f = await req.formData(); } catch { return json({ ok: false, error: 'Μη αποδεκτό αίτημα.' }, 400, okOrigin); }
    const get = (k) => f.get(k) ?? '';

    if (get('website')) return json({ ok: true }, 200, okOrigin);               // bot: σιωπηλή «επιτυχία»
    if ((parseInt(get('elapsed'), 10) || 0) < 3000) return json({ ok: false, error: 'Η φόρμα στάλθηκε πολύ γρήγορα. Δοκιμάστε ξανά.' }, 400, okOrigin);

    const ip = req.headers.get('CF-Connecting-IP') || '';
    // Όριο αποστολών ανά επισκέπτη (binding RL στο wrangler.toml). Αν δεν υπάρχει, η φόρμα συνεχίζει κανονικά.
    if (env.RL && ip) {
      try {
        const { success } = await env.RL.limit({ key: ip });
        if (!success) return json({ ok: false, error: `Πολλές αποστολές σε λίγο χρόνο. Δοκιμάστε ξανά σε λίγα λεπτά ή ${PHONES}` }, 429, okOrigin);
      } catch { /* σε σφάλμα του ορίου δεν μπλοκάρουμε */ }
    }
    const hosts = allowed.map((o) => o.replace(/^https?:\/\//, ''));
    if (!(await turnstileOk(env, String(get('cf_token')), ip, hosts))) {
      return json({ ok: false, error: 'Ο έλεγχος ασφαλείας απέτυχε. Ανανεώστε τη σελίδα και δοκιμάστε ξανά.' }, 400, okOrigin);
    }

    const form = String(get('form'));
    const when = new Date().toLocaleString('el-GR', { timeZone: 'Europe/Athens' });
    let subject, text, replyTo = '';

    if (form === 'contact') {
      const name = clean(get('name')), phone = clean(get('phone'), 30);
      let email = clean(get('email'), 120);
      const office = clean(get('office'), 40), type = clean(get('type'), 60);
      const message = String(get('message')).replace(/<[^>]*>/g, '').trim().slice(0, 3000);
      if (!name || digits(phone).length < 10) return json({ ok: false, error: 'Συμπληρώστε ονοματεπώνυμο και τηλέφωνο.' }, 400, okOrigin);
      if (email && !validEmail(email)) email = '';
      subject = `Νέο αίτημα από το site: ${type} (${office})`;
      text = `Νέο μήνυμα από τη φόρμα επικοινωνίας του acbo.gr\n\nΟνοματεπώνυμο: ${name}\nΤηλέφωνο: ${phone}\nEmail: ${email || '-'}\nΓραφείο: ${office}\nΘέμα: ${type}\n\nΜήνυμα:\n${message || '-'}\n\n---\nΗμερομηνία: ${when}`;
      replyTo = email;
    } else {
      return json({ ok: false, error: 'Μη αποδεκτό αίτημα.' }, 400, okOrigin);
    }

    const sent = await graphSend(env, subject, text, replyTo);
    if (sent && replyTo && env.MAIL_AUTOREPLY_FROM) {
      const job = autoReply(env, replyTo);
      if (ctx && ctx.waitUntil) ctx.waitUntil(job); else await job;
    }
    return sent ? json({ ok: true }, 200, okOrigin)
                : json({ ok: false, error: `Δεν ήταν δυνατή η αποστολή. ${PHONES}` }, 500, okOrigin);
  },
};
