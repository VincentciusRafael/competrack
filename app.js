/* =====================================================
   JALUR LOMBA - app.js (versi perbaikan)
   ===================================================== */
const SUPABASE_URL = 'https://ohflajxldqrvihzeodkp.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_YvO86SP0ObZhanXCCWdRSg_TLa5LyqM';

const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

/* ---------- STATE ---------- */
const S = {
  user: null, profile: null,
  comps: [], stages: [], teams: [], members: [], parts: [], events: [],
  f: { q: '', level: '', status: '', team: '' },
  desc: true, view: null, booted: null,
};

const isAdmin = () => Boolean(
  S.user?.id &&
  S.profile?.id === S.user.id &&
  S.profile?.role === 'admin'
);

function assertAdmin() {
  if (!isAdmin()) {
    throw new Error('Akses ditolak: fitur ini hanya untuk admin.');
  }
}

/* ---------- HELPER ---------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
}[c]));

const today0 = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
};

const daysLeft = d =>
  d ? Math.round((new Date(d + 'T00:00:00') - today0()) / 864e5) : null;

const fmt = d =>
  d ? new Date(d + 'T00:00:00').toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric'
  }) : '-';

const chip = (t, c = 'gray') => `<span class="chip ${c}">${t}</span>`;

const LEVELS = {
  lokal: { l: 'Lokal', i: '📍' },
  regional: { l: 'Regional', i: '🗺️' },
  nasional: { l: 'Nasional', i: '🇮🇩' },
  internasional: { l: 'Internasional', i: '🌏' },
};

const levelBadge = k => {
  const key = LEVELS[k] ? k : 'nasional';
  const v = LEVELS[key];
  return `<span class="lv lv-${key}">${v.i} ${v.l}</span>`;
};

function countdown(d) {
  const n = daysLeft(d);
  if (n === null) return '';
  if (n < 0) return chip('Selesai', 'gray');
  if (n === 0) return chip('Hari ini', 'rose pulse');
  if (n <= 3) return chip(`H-${n}`, 'rose');
  if (n <= 7) return chip(`H-${n}`, 'amber');
  return chip(`H-${n}`, 'mint');
}

const stagesOf = id =>
  S.stages
    .filter(s => s.competition_id === id)
    .sort((a, b) => a.position - b.position);

const teamName = id =>
  S.teams.find(t => t.id === id)?.name || '(tim dihapus)';

const membersOf = id =>
  S.members.filter(m => m.team_id === id);

function toast(msg, urgent = false) {
  const el = document.createElement('div');
  el.className = 'toast text-sm' + (urgent ? ' urgent' : '');
  el.innerHTML = msg;
  $('#toasts').appendChild(el);

  setTimeout(() => {
    el.classList.add('out');
    setTimeout(() => el.remove(), 300);
  }, 4500);
}

function errorText(error) {
  return [
    error?.message,
    error?.details,
    error?.hint,
    error?.code ? `Kode: ${error.code}` : ''
  ].filter(Boolean).join(' · ');
}

function tableFromQuery(query) {
  try {
    const url = query?.url;
    if (url) {
      return new URL(String(url)).pathname.split('/').filter(Boolean).pop() || 'database';
    }
  } catch (_) {}

  return 'database';
}

async function run(promise, okMsg, tableName) {
  const table = tableName || tableFromQuery(promise);
  const { data, error } = await promise;

  if (error) {
    toast(
      `⚠️ Tabel <b>${esc(table)}</b>: ${esc(errorText(error))}`,
      true
    );
    throw error;
  }

  if (okMsg) toast(okMsg);
  return data;
}

/* ---------- AUTH ---------- */
let authMode = 'login';

function showAuth() {
  $('#app').classList.add('hidden');
  $('#auth').classList.remove('hidden');
  $('#auth').classList.add('flex');
}

function setAuthTab(tab) {
  authMode = tab;

  $('#tabLogin').className =
    'btn flex-1 justify-center ' +
    (tab === 'login' ? 'btn-primary' : 'btn-ghost');

  $('#tabRegister').className =
    'btn flex-1 justify-center ' +
    (tab === 'register' ? 'btn-primary' : 'btn-ghost');

  $('#nameWrap').classList.toggle('hidden', tab === 'login');
  $('#authSubmit').textContent =
    tab === 'login' ? 'Masuk' : 'Buat akun';

  $('#authMsg').classList.add('hidden');
}

async function handleAuth(form) {
  const f = Object.fromEntries(new FormData(form));
  const msg = $('#authMsg');

  msg.classList.add('hidden');
  msg.style.color = 'var(--rose)';

  let res;

  if (authMode === 'login') {
    res = await sb.auth.signInWithPassword({
      email: f.email,
      password: f.password
    });
  } else {
    res = await sb.auth.signUp({
      email: f.email,
      password: f.password,
      options: {
        data: { full_name: f.full_name }
      }
    });
  }

  if (res.error) {
    msg.textContent = res.error.message;
    msg.classList.remove('hidden');
    return;
  }

  if (authMode === 'register' && !res.data.session) {
    msg.style.color = 'var(--mint)';
    msg.textContent =
      'Akun dibuat. Cek email untuk konfirmasi, lalu masuk.';
    msg.classList.remove('hidden');
  }
}

let activeBootId = null;

function resetSession() {
  activeBootId = null;
  S.booted = null;
  S.user = null;
  S.profile = null;
}

function showBootError(error) {
  resetSession();
  showAuth();

  const msg = $('#authMsg');
  msg.textContent =
    `Gagal menyiapkan akun: ${
      error?.table ? `tabel ${error.table}: ` : ''
    }${
      errorText(error) ||
      error?.message ||
      'Kesalahan tidak diketahui'
    }`;

  msg.style.color = 'var(--rose)';
  msg.classList.remove('hidden');

  console.error('[Jalur Lomba] Boot gagal:', error);
}

sb.auth.onAuthStateChange((_event, session) => {
  if (session?.user) {
    if (activeBootId === session.user.id) return;

    activeBootId = session.user.id;

    // setTimeout menghindari deadlock supabase-js saat query dipanggil
    // langsung di dalam callback onAuthStateChange.
    setTimeout(() => {
      boot(session.user).catch(showBootError);
    }, 0);
  } else {
    resetSession();

    S.comps = [];
    S.stages = [];
    S.teams = [];
    S.members = [];
    S.parts = [];
    S.events = [];

    $('#app').classList.add('hidden');
    showAuth();
  }
});

async function boot(user) {
  S.user = user;

  // Profil dicari berdasarkan UUID sesi Supabase.
  const {
    data: profile,
    error: profileError
  } = await sb
    .from('profiles')
    .select('id,email,role')
    .eq('id', user.id)
    .maybeSingle();

  if (profileError) {
    profileError.table = 'profiles';
    throw profileError;
  }

  if (!profile) {
    const missing = new Error(
      `Profil untuk UUID ${user.id} tidak ditemukan di tabel profiles. ` +
      'Jalankan SQL perbaikan profil terlebih dahulu.'
    );

    missing.table = 'profiles';
    throw missing;
  }

  S.profile = profile;

  await loadAll();

  // Abaikan hasil boot lama jika pengguna sudah logout/ganti akun.
  if (activeBootId !== user.id) return;

  S.booted = user.id;

  $('#auth').classList.add('hidden');
  $('#auth').classList.remove('flex');
  $('#app').classList.remove('hidden');

  $('#userEmail').textContent =
    user.email || profile.email || '';

  $('#roleBadge').textContent =
    isAdmin() ? 'Admin' : 'User';

  $$('.admin-only').forEach(el => {
    el.classList.toggle('hidden', !isAdmin());
  });

  renderAll();
  announceNotifs();
}

async function loadAll() {
  const names = [
    'competitions',
    'competition_stages',
    'teams',
    'team_members',
    'participations',
    'timeline_events'
  ];

  let results;

  try {
    results = await Promise.all(
      names.map(async table => {
        const { data, error } = await sb
          .from(table)
          .select('*');

        if (error) {
          throw {
            table,
            message: error.message,
            details: error.details,
            hint: error.hint,
            code: error.code
          };
        }

        return data || [];
      })
    );
  } catch (failure) {
    const table = failure?.table || 'tidak diketahui';
    const message = errorText(failure);

    toast(
      `⚠️ Gagal memuat tabel <b>${esc(table)}</b>: ${esc(message)}`,
      true
    );

    console.error(
      `[Jalur Lomba] Gagal memuat tabel ${table}:`,
      failure
    );

    throw failure;
  }

  [
    S.comps,
    S.stages,
    S.teams,
    S.members,
    S.parts,
    S.events
  ] = results;

  return results;
}

function renderAll() {
  renderTeams();
  renderTimeline();
  renderBell();
}

async function reload() {
  await loadAll();
  renderAll();
  refreshModal();
}

/* ---------- SIDEBAR TIM ---------- */
function renderTeams() {
  $('#teamAll').classList.toggle('active', !S.f.team);

  $('#teamList').innerHTML = S.teams.map(t => {
    const ms = membersOf(t.id);
    const active = S.f.team === t.id;
    const n = S.parts.filter(p => p.team_id === t.id).length;

    return `<div>
      <button
        class="team-item w-full text-left rounded-xl px-3 py-2 ${active ? 'active' : ''}"
        data-act="team-filter"
        data-id="${t.id}"
      >
        <div class="text-sm font-semibold">${esc(t.name)}</div>
        <div class="text-xs" style="color:var(--mute)">
          ${ms.length} anggota, ${n} lomba
        </div>
      </button>

      ${
        active
          ? `<div class="pl-4 py-1 space-y-0.5 text-xs" style="color:var(--mute)">
              ${
                ms.map(m =>
                  `<div>${esc(m.name)}${
                    m.role
                      ? ` <span style="opacity:.6">(${esc(m.role)})</span>`
                      : ''
                  }</div>`
                ).join('') || 'Belum ada anggota'
              }
            </div>`
          : ''
      }
    </div>`;
  }).join('') || `
    <p class="text-xs px-2" style="color:var(--mute)">
      Belum ada tim.
    </p>
  `;
}

/* ---------- TIMELINE ---------- */
function buildItems() {
  const { q, level, status, team } = S.f;
  const items = [];

  S.comps.forEach(c => {
    const parts = S.parts.filter(
      p => p.competition_id === c.id
    );

    const dl = daysLeft(c.registration_deadline);

    if (level && c.level !== level) return;

    if (
      q &&
      !`${c.title} ${c.organizer} ${c.theme} ${c.category}`
        .toLowerCase()
        .includes(q.toLowerCase())
    ) return;

    if (status === 'belum' && parts.length) return;
    if (status === 'sudah' && !parts.length) return;

    if (
      status === 'tutup' &&
      !(dl !== null && dl >= 0 && dl <= 7)
    ) return;

    if (team && !parts.some(p => p.team_id === team)) return;

    const date =
      c.registration_deadline ||
      c.submission_deadline ||
      c.created_at?.slice(0, 10);

    items.push({ kind: 'comp', date, c, parts });

    if (status === 'belum') return;

    S.events.filter(e =>
      e.competition_id === c.id &&
      e.event_date &&
      (!team || e.team_id === team)
    ).forEach(e => {
      items.push({
        kind: 'event',
        date: e.event_date,
        c,
        e
      });
    });
  });

  items.sort((a, b) =>
    (a.date || '').localeCompare(b.date || '')
  );

  if (S.desc) items.reverse();

  return items;
}

function cardHTML(it) {
  const { c } = it;

  if (it.kind === 'event') {
    const n = daysLeft(it.date);

    return `<div
      class="tl-card panel event ${n !== null && n < 0 ? 'past' : ''}"
      data-act="open-comp"
      data-id="${c.id}"
      tabindex="0"
    >
      <div class="flex items-center gap-2 mb-1.5">
        ${chip('Lolos tahap berikutnya', 'mint')}
        ${countdown(it.date)}
      </div>

      <div class="text-xs mb-1" style="color:var(--mute)">
        ${fmt(it.date)}
      </div>

      <h3 class="font-bold text-[1.05rem] leading-snug">
        ${esc(it.e.title)}
      </h3>

      <p class="text-sm mt-1" style="color:var(--mute)">
        ${esc(c.title)}
      </p>

      <p class="text-xs mt-2 font-semibold" style="color:var(--mint)">
        👥 ${esc(teamName(it.e.team_id))}
      </p>
    </div>`;
  }

  const n = daysLeft(it.date);

  const followed = it.parts.length
    ? `<span class="text-xs font-semibold" style="color:var(--mint)">
        ✅ Diikuti: ${it.parts.map(p => esc(teamName(p.team_id))).join(', ')}
      </span>`
    : `<span class="text-xs" style="color:var(--mute)">
        ⭕ Belum diikuti
      </span>`;

  return `<div
    class="tl-card panel ${n !== null && n < 0 ? 'past' : ''}"
    data-act="open-comp"
    data-id="${c.id}"
    tabindex="0"
  >
    <div class="flex items-center gap-2 mb-2 flex-wrap">
      ${levelBadge(c.level)}
      ${countdown(c.registration_deadline)}
      ${c.repo_url ? chip('🐙 GitHub', 'gray') : ''}
    </div>

    <h3 class="font-bold text-[1.1rem] leading-snug">
      ${esc(c.title)}
    </h3>

    <p class="text-xs mt-0.5" style="color:var(--mute)">
      ${esc(c.organizer || '')}
      ${c.category ? ' · ' + esc(c.category) : ''}
    </p>

    ${
      c.summary
        ? `<p class="text-sm mt-2 line-clamp-2" style="color:#b9bedb">
            ${esc(c.summary)}
          </p>`
        : ''
    }

    <div
      class="text-xs mt-3 pt-2 border-t flex flex-wrap justify-between gap-1"
      style="border-color:var(--line);color:var(--mute)"
    >
      <span>
        Tutup daftar:
        <b style="color:var(--text)">${fmt(c.registration_deadline)}</b>
      </span>
      ${followed}
    </div>
  </div>`;
}

let io;

function renderTimeline() {
  const items = buildItems();

  const total = S.comps.length;
  const followed = new Set(
    S.parts.map(p => p.competition_id)
  ).size;

  const soon = S.comps.filter(c => {
    const d = daysLeft(c.registration_deadline);
    return d !== null && d >= 0 && d <= 7;
  }).length;

  $('#summaryLine').textContent =
    `${total} lomba, ${followed} sudah diikuti, ${soon} segera ditutup`;

  $('#sortBtn').textContent =
    'Urutan: ' + (S.desc ? 'terbaru di atas' : 'terlama di atas');

  $('#teamFilterNote').textContent =
    S.f.team
      ? `Menampilkan lomba tim ${teamName(S.f.team)}`
      : '';

  if (!items.length) {
    $('#timeline').innerHTML = `
      <div class="panel p-10 text-center ml-0" style="margin-left:0">
        <div class="text-4xl mb-2">🔍</div>
        <p class="font-display font-bold text-lg">
          Belum ada lomba yang cocok
        </p>
        <p class="text-sm mt-1" style="color:var(--mute)">
          ${
            isAdmin()
              ? 'Klik "Tambah lomba" untuk mulai mengisi timeline.'
              : 'Coba ubah kata kunci atau filter.'
          }
        </p>
      </div>
    `;
    return;
  }

  $('#timeline').innerHTML = items.map((it, i) => {
    const n = daysLeft(it.date);

    const dot =
      it.kind === 'event'
        ? 'event'
        : n !== null && n < 0
          ? 'done'
          : n !== null && n <= 7
            ? 'soon'
            : '';

    return `<div
      class="tl-item ${i % 2 ? 'left' : 'right'}"
      style="--d:${Math.min(i, 6) * 60}ms"
    >
      <span class="tl-dot ${dot}"></span>
      ${cardHTML(it)}
    </div>`;
  }).join('');

  io?.disconnect();

  io = new IntersectionObserver(es => {
    es.forEach(e => {
      if (e.isIntersecting) {
        e.target.classList.add('in');
        io.unobserve(e.target);
      }
    });
  }, { threshold: .12 });

  $$('.tl-item').forEach(el => io.observe(el));
}

/* ---------- MODAL ---------- */
function openModal(html, wide) {
  const m = $('#modal');
  const body = $('#modalBody');

  const keep = m.classList.contains('hidden')
    ? 0
    : body.scrollTop;

  $('#modalPanel').style.maxWidth =
    wide ? '48rem' : '42rem';

  body.innerHTML = html;

  if (m.classList.contains('hidden')) {
    m.classList.remove('hidden');
    m.classList.remove('open');
    void m.offsetWidth;
    m.classList.add('open');
  }

  body.scrollTop = keep;
}

function closeModal() {
  $('#modal').classList.add('hidden');
  S.view = null;
}

function refreshModal() {
  if (!S.view) return;

  if (S.view.type === 'comp') {
    showComp(S.view.id);
  } else if (S.view.type === 'teams') {
    showTeams();
  }
}

/* ---------- GITHUB ---------- */
const GH = { cache: {} };

// Terima "https://github.com/pemilik/repo", "github.com/pemilik/repo", atau "pemilik/repo".
function parseRepo(input) {
  const raw = String(input || '').trim();
  if (!raw) return null;

  let m = raw.match(
    /^(?:https?:\/\/)?(?:www\.)?github\.com\/([\w.-]+)\/([\w.-]+?)(?:\.git)?(?:[\/?#].*)?$/i
  );
  if (!m) m = raw.match(/^([\w.-]+)\/([\w.-]+?)(?:\.git)?$/);
  if (!m) return null;

  return {
    owner: m[1],
    repo: m[2],
    url: `https://github.com/${m[1]}/${m[2]}`
  };
}

async function ghGet(path, asText = false) {
  const res = await fetch('https://api.github.com' + path, {
    headers: {
      Accept: asText
        ? 'application/vnd.github.raw+json'
        : 'application/vnd.github+json'
    }
  });

  if (res.status === 404) {
    throw new Error('Repo tidak ditemukan, atau bersifat privat.');
  }

  if (res.status === 403 || res.status === 429) {
    throw new Error(
      'Batas permintaan GitHub tercapai. Coba lagi beberapa menit lagi.'
    );
  }

  if (!res.ok) throw new Error(`GitHub mengembalikan status ${res.status}.`);

  return asText ? res.text() : res.json();
}

// Data repo disimpan 5 menit agar buka-tutup detail lomba tidak boros kuota API.
async function repoInfo(r, withReadme = false) {
  const key = `${r.owner}/${r.repo}`.toLowerCase();
  const hit = GH.cache[key];

  if (
    hit &&
    Date.now() - hit.t < 5 * 60e3 &&
    (!withReadme || hit.readme !== undefined)
  ) {
    return hit;
  }

  const meta = await ghGet(`/repos/${r.owner}/${r.repo}`);

  const [commits, readme] = await Promise.all([
    ghGet(`/repos/${r.owner}/${r.repo}/commits?per_page=5`).catch(() => []),
    withReadme
      ? ghGet(`/repos/${r.owner}/${r.repo}/readme`, true).catch(() => '')
      : Promise.resolve(hit?.readme)
  ]);

  const out = { t: Date.now(), meta, commits, readme };
  GH.cache[key] = out;
  return out;
}

const prettyRepoName = n =>
  String(n || '')
    .replace(/[-_]+/g, ' ')
    .replace(/\b\w/g, c => c.toUpperCase());

// Ambil judul, deskripsi, dan syarat dari README sebagai draf awal.
function readmeToDraft(md) {
  const clean = String(md || '')
    .replace(/\r/g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1');

  const lines = clean.split('\n');

  const h1 = lines.find(l => /^#\s+\S/.test(l));
  const title = h1
    ? h1.replace(/^#\s+/, '').replace(/[`*_]/g, '').trim()
    : '';

  const paras = [];
  let buf = [];
  let inCode = false;

  for (const l of lines) {
    if (/^\s*```/.test(l)) {
      inCode = !inCode;
      continue;
    }

    if (inCode) continue;

    if (!l.trim() || /^\s*(#|[-*+]\s|\d+\.\s|\||>)/.test(l)) {
      if (buf.length) {
        paras.push(buf.join(' ').trim());
        buf = [];
      }
      continue;
    }

    buf.push(l.trim());
  }

  if (buf.length) paras.push(buf.join(' ').trim());

  const good = paras.filter(x => x.length > 30);

  const description = good.slice(0, 4).join('\n\n').slice(0, 1500);

  const reqIdx = lines.findIndex(l =>
    /^#{1,6}\s+.*(syarat|ketentuan|persyaratan|peraturan|requirement|rules?)/i.test(l)
  );

  const requirements = [];

  if (reqIdx >= 0) {
    for (let i = reqIdx + 1; i < lines.length; i++) {
      if (/^#{1,6}\s/.test(lines[i])) break;

      const m = lines[i].match(/^\s*(?:[-*+]|\d+\.)\s+(.*\S)/);
      if (m) requirements.push(m[1].replace(/[`*_]/g, '').trim());
      if (requirements.length >= 15) break;
    }
  }

  return {
    title,
    summary: good[0] ? good[0].slice(0, 240) : '',
    description,
    requirements: requirements.join('\n')
  };
}

function setGhStatus(msg, isError = false) {
  const el = $('#ghStatus');
  if (!el) return;

  el.textContent = msg;
  el.style.color = isError ? 'var(--rose)' : 'var(--mint)';
  el.classList.remove('hidden');
}

// Isi formulir dari repo. Kolom yang sudah terisi tidak ditimpa.
async function importFromRepo() {
  const form = $('form[data-form="comp"]');
  if (!form) return;

  const input = $('[name=repo_url]', form);
  const r = parseRepo(input.value);

  if (!r) {
    setGhStatus(
      'Format tautan tidak dikenali. Contoh: https://github.com/pemilik/nama-repo',
      true
    );
    return;
  }

  setGhStatus('Mengambil data dari GitHub…');

  try {
    const { meta, readme } = await repoInfo(r, true);
    const d = readmeToDraft(readme);

    input.value = r.url;

    const filled = [];

    const put = (name, val, label) => {
      const el = $(`[name=${name}]`, form);

      if (el && val && !el.value.trim()) {
        el.value = val;
        filled.push(label);
      }
    };

    put('title', d.title || prettyRepoName(meta.name), 'judul');
    put('summary', meta.description || d.summary, 'ringkasan');
    put('description', d.description, 'deskripsi');
    put('requirements', d.requirements, 'syarat');

    setGhStatus(
      filled.length
        ? `Terhubung ke ${meta.full_name}. Terisi: ${filled.join(', ')}. ` +
          'Lengkapi tingkat, tanggal, dan info lain secara manual.'
        : `Terhubung ke ${meta.full_name}. Kolom yang sudah terisi tidak ditimpa.`
    );
  } catch (err) {
    setGhStatus(err.message || 'Gagal mengambil data dari GitHub.', true);
  }
}

// Kartu info repo di detail lomba (dimuat setelah modal tampil).
async function fillRepoBox(url) {
  const box = $('#ghBox');
  if (!box) return;

  const r = parseRepo(url);

  if (!r) {
    box.textContent = 'Tautan repo tidak valid.';
    return;
  }

  const name = `${esc(r.owner)}/${esc(r.repo)}`;

  const open = `<a
    class="btn btn-soft btn-sm"
    target="_blank"
    rel="noopener noreferrer"
    href="${esc(r.url)}"
  >Buka di GitHub</a>`;

  try {
    const { meta, commits } = await repoInfo(r);

    if (!box.isConnected) return;

    const when = iso => (iso ? fmt(String(iso).slice(0, 10)) : '-');

    const list = (Array.isArray(commits) ? commits : []).map(cm => {
      const msg = String(cm.commit?.message || '').split('\n')[0].slice(0, 80);

      return `<li class="flex items-start justify-between gap-3">
        <a
          class="underline min-w-0 truncate"
          style="color:#c5c9e4"
          target="_blank"
          rel="noopener noreferrer"
          href="${esc(cm.html_url)}"
        >${esc(msg)}</a>
        <span class="text-xs shrink-0" style="color:var(--mute)">
          ${esc(cm.commit?.author?.name || '')} · ${when(cm.commit?.author?.date)}
        </span>
      </li>`;
    }).join('');

    box.innerHTML = `
      <div class="flex flex-wrap items-start justify-between gap-2">
        <div class="min-w-0">
          <div class="font-semibold" style="color:var(--text)">🐙 ${name}</div>
          <div class="text-xs mt-0.5">
            ${esc(meta.description || 'Repo ini belum punya deskripsi.')}
          </div>
        </div>
        ${open}
      </div>

      <div class="flex flex-wrap gap-1.5 mt-2.5">
        ${meta.language ? chip(esc(meta.language), 'indigo') : ''}
        ${chip('⭐ ' + (meta.stargazers_count ?? 0))}
        ${chip('🍴 ' + (meta.forks_count ?? 0))}
        ${chip('🐞 ' + (meta.open_issues_count ?? 0) + ' isu')}
        ${chip('Update terakhir ' + when(meta.pushed_at))}
      </div>

      ${
        list
          ? `<div class="text-xs font-semibold mt-3 mb-1.5" style="color:var(--text)">
              Commit terbaru
            </div>
            <ul class="text-sm space-y-1">${list}</ul>`
          : ''
      }
    `;
  } catch (err) {
    if (!box.isConnected) return;

    box.innerHTML = `
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div class="font-semibold" style="color:var(--text)">🐙 ${name}</div>
          <div class="text-xs mt-0.5" style="color:var(--rose)">
            ${esc(err.message || 'Gagal memuat data repo.')}
          </div>
        </div>
        ${open}
      </div>`;
  }
}

/* --- detail lomba --- */
function partLabel(p) {
  if (p.status === 'gugur') {
    return chip('Gugur', 'rose');
  }

  if (p.status === 'juara') {
    return chip('🏆 Juara / lolos final', 'amber');
  }

  const s = S.stages.find(
    x => x.id === p.current_stage_id
  );

  return chip(
    s ? 'Di tahap ' + esc(s.name) : 'Terdaftar',
    'indigo'
  );
}

function showComp(id) {
  const c = S.comps.find(x => x.id === id);

  if (!c) return closeModal();

  S.view = { type: 'comp', id };

  const stages = stagesOf(id);
  const parts = S.parts.filter(
    p => p.competition_id === id
  );

  const reqs = (c.requirements || '')
    .split('\n')
    .map(x => x.trim())
    .filter(Boolean);

  const free = S.teams.filter(t =>
    !parts.some(p => p.team_id === t.id)
  );

  const info = (k, v) => v
    ? `<div class="rounded-lg p-2.5" style="background:var(--bg)">
        <div class="text-[11px]" style="color:var(--mute)">${k}</div>
        <div class="text-sm font-semibold mt-0.5">${v}</div>
      </div>`
    : '';

  const partsHTML = parts.map(p => {
    const st = stagesOf(id);
    const idx = st.findIndex(
      s => s.id === p.current_stage_id
    );

    const next = st[idx + 1];

    const actions =
      isAdmin() && p.status === 'terdaftar'
        ? `
          <button
            class="btn btn-ok btn-sm"
            data-act="part-lolos"
            data-id="${p.id}"
          >
            ${next ? 'Lolos ke ' + esc(next.name) : 'Juara / lolos final'}
          </button>

          <button
            class="btn btn-danger btn-sm"
            data-act="part-gugur"
            data-id="${p.id}"
          >
            Gugur
          </button>
        `
        : '';

    const del = isAdmin()
      ? `<button
          class="btn btn-ghost btn-sm"
          data-act="part-del"
          data-id="${p.id}"
          title="Batalkan keikutsertaan"
        >🗑</button>`
      : '';

    return `<div
      class="rounded-xl p-3 flex flex-wrap items-center gap-2 justify-between"
      style="background:var(--bg)"
    >
      <div>
        <div class="font-semibold text-sm">
          👥 ${esc(teamName(p.team_id))}
        </div>
        <div class="mt-1">${partLabel(p)}</div>
      </div>

      <div class="flex gap-1.5 flex-wrap">
        ${actions}
        ${del}
      </div>
    </div>`;
  }).join('') || `
    <p class="text-sm" style="color:var(--mute)">
      Belum ada tim yang mengikuti lomba ini.
    </p>
  `;

  openModal(`
    <div class="mb-4">
      ${levelBadge(c.level)}

      <h2 class="text-2xl sm:text-[1.7rem] font-extrabold leading-tight mt-2">
        ${esc(c.title)}
      </h2>

      <p class="text-sm mt-1" style="color:var(--mute)">
        ${esc(c.organizer || '')}
      </p>

      <div class="flex gap-2 mt-3 flex-wrap">
        ${countdown(c.registration_deadline)}
        ${
          parts.length
            ? chip('✅ Sudah diikuti', 'mint')
            : chip('⭕ Belum diikuti', 'gray')
        }
      </div>
    </div>

    ${
      c.summary
        ? `<div
            class="rounded-xl p-4 mb-5"
            style="background:linear-gradient(135deg,rgba(124,131,255,.16),rgba(92,200,255,.07));border:1px solid rgba(124,131,255,.3)"
          >
            <div class="sec-title">Ringkasan</div>
            <p class="text-sm leading-relaxed">${esc(c.summary)}</p>
          </div>`
        : ''
    }

    <div class="grid grid-cols-2 gap-2 mb-5">
      ${info('Tutup pendaftaran', fmt(c.registration_deadline))}
      ${
        info(
          'Deadline pengumpulan',
          c.submission_deadline ? fmt(c.submission_deadline) : ''
        )
      }
      ${info('Tema', esc(c.theme))}
      ${info('Kategori', esc(c.category))}
      ${
        c.link
          ? info(
              'Tautan',
              `<a
                class="underline"
                style="color:var(--accent)"
                target="_blank"
                rel="noopener noreferrer"
                href="${esc(c.link)}"
              >Buka halaman lomba</a>`
            )
          : ''
      }
    </div>

    ${
      c.description
        ? `<div class="mb-5">
            <div class="sec-title">Deskripsi lomba</div>
            <p
              class="text-sm leading-relaxed whitespace-pre-line"
              style="color:#c5c9e4"
            >${esc(c.description)}</p>
          </div>`
        : ''
    }

    ${
      reqs.length
        ? `<div class="mb-5">
            <div class="sec-title">Syarat lomba</div>
            <ul
              class="text-sm space-y-1.5 list-disc pl-5"
              style="color:#c5c9e4"
            >
              ${reqs.map(r => `<li>${esc(r)}</li>`).join('')}
            </ul>
          </div>`
        : ''
    }

    ${
      stages.length
        ? `<div class="mb-5">
            <div class="sec-title">Timeline lomba</div>
            <div class="space-y-3.5">
              ${stages.map(s => {
                const n = daysLeft(s.stage_date);

                return `<div class="stage-line ${n !== null && n < 0 ? 'past' : ''}">
                  <div class="flex items-center gap-2 flex-wrap">
                    <b class="text-sm">${esc(s.name)}</b>
                    ${countdown(s.stage_date)}
                  </div>
                  <div class="text-xs" style="color:var(--mute)">
                    ${fmt(s.stage_date)}
                  </div>
                </div>`;
              }).join('')}
            </div>
          </div>`
        : ''
    }

    ${
      c.repo_url
        ? `<div class="mb-5">
            <div class="sec-title">Repositori proyek</div>
            <div
              id="ghBox"
              class="rounded-xl p-3 text-sm"
              style="background:var(--bg);color:var(--mute)"
            >Memuat data repo…</div>
          </div>`
        : ''
    }

    <div class="mb-2">
      <div class="sec-title">Tim yang mengikuti</div>
      <div class="space-y-2">${partsHTML}</div>

      ${
        isAdmin()
          ? (
              free.length
                ? `<form
                    data-form="part-add"
                    data-id="${id}"
                    class="flex gap-2 mt-3"
                  >
                    <select name="team" class="input" required>
                      <option value="">Pilih tim...</option>
                      ${free.map(t =>
                        `<option value="${t.id}">${esc(t.name)}</option>`
                      ).join('')}
                    </select>

                    <button class="btn btn-primary shrink-0">
                      Tandai sudah diikuti
                    </button>
                  </form>`
                : `<p class="text-xs mt-3" style="color:var(--mute)">
                    Semua tim sudah terdaftar, atau belum ada tim.
                    Tambah tim lewat "Kelola tim".
                  </p>`
            )
          : ''
      }
    </div>

    ${
      isAdmin()
        ? `<div
            class="flex gap-2 pt-4 mt-4 border-t"
            style="border-color:var(--line)"
          >
            <button
              class="btn btn-soft"
              data-act="edit-comp"
              data-id="${id}"
            >✏️ Edit lomba</button>

            <button
              class="btn btn-danger"
              data-act="del-comp"
              data-id="${id}"
            >Hapus lomba</button>
          </div>`
        : ''
    }
  `);

  fillRepoBox(c.repo_url);
}

/* --- form lomba (admin) --- */
const stageRow = (s = {}) => `
  <div class="stage-row flex gap-2" data-id="${s.id || ''}">
    <input
      class="input flex-1"
      name="sname"
      placeholder="Nama tahap (mis. Semifinal)"
      value="${esc(s.name || '')}"
    >

    <input
      type="date"
      class="input"
      style="width:10.5rem"
      name="sdate"
      value="${s.stage_date || ''}"
    >

    <button
      type="button"
      class="btn btn-ghost"
      data-act="stage-del"
      aria-label="Hapus tahap"
    >✕</button>
  </div>
`;

function showCompForm(id) {
  assertAdmin();

  const c = S.comps.find(x => x.id === id) || {};

  S.view = null;

  const stages = id ? stagesOf(id) : [];

  openModal(`
    <h2 class="text-xl font-extrabold mb-4">
      ${id ? 'Edit lomba' : 'Tambah lomba'}
    </h2>

    <form data-form="comp" data-id="${id || ''}" class="space-y-3">
      <div
        class="rounded-xl p-3"
        style="background:var(--bg);border:1px dashed var(--line)"
      >
        <label class="lbl">🐙 Repo GitHub proyek (opsional)</label>

        <div class="flex gap-2">
          <input
            class="input"
            name="repo_url"
            placeholder="https://github.com/pemilik/nama-repo"
            value="${esc(c.repo_url)}"
          >

          <button
            type="button"
            class="btn btn-soft shrink-0"
            data-act="gh-import"
          >Ambil data</button>
        </div>

        <p class="text-xs mt-1.5" style="color:var(--mute)">
          Judul, ringkasan, deskripsi, dan syarat diisi dari README bila
          kolomnya masih kosong. Sisanya bisa kamu sesuaikan. Tautan repo
          tetap tersimpan dan tampil di detail lomba.
        </p>

        <p id="ghStatus" class="text-xs mt-1.5 hidden"></p>
      </div>

      <div>
        <label class="lbl">Judul lomba *</label>
        <input
          class="input"
          name="title"
          required
          value="${esc(c.title)}"
        >
      </div>

      <div class="grid grid-cols-2 gap-3">
        <div>
          <label class="lbl">Tingkat *</label>
          <select class="input" name="level">
            ${Object.entries(LEVELS).map(([k, v]) =>
              `<option
                value="${k}"
                ${(c.level || 'nasional') === k ? 'selected' : ''}
              >${v.l}</option>`
            ).join('')}
          </select>
        </div>

        <div>
          <label class="lbl">Penyelenggara</label>
          <input
            class="input"
            name="organizer"
            value="${esc(c.organizer)}"
          >
        </div>

        <div>
          <label class="lbl">Kategori</label>
          <input
            class="input"
            name="category"
            placeholder="mis. Web Development"
            value="${esc(c.category)}"
          >
        </div>

        <div>
          <label class="lbl">Tema (jika ada)</label>
          <input
            class="input"
            name="theme"
            value="${esc(c.theme)}"
          >
        </div>

        <div>
          <label class="lbl">Tutup pendaftaran</label>
          <input
            type="date"
            class="input"
            name="registration_deadline"
            value="${c.registration_deadline || ''}"
          >
        </div>

        <div>
          <label class="lbl">Deadline pengumpulan karya</label>
          <input
            type="date"
            class="input"
            name="submission_deadline"
            value="${c.submission_deadline || ''}"
          >
        </div>
      </div>

      <div>
        <label class="lbl">Tautan lomba</label>
        <input
          class="input"
          type="url"
          name="link"
          placeholder="https://..."
          value="${esc(c.link)}"
        >
      </div>

      <div>
        <label class="lbl">Ringkasan singkat</label>
        <textarea
          class="input"
          name="summary"
          style="min-height:70px"
        >${esc(c.summary)}</textarea>
      </div>

      <div>
        <label class="lbl">Deskripsi lomba</label>
        <textarea
          class="input"
          name="description"
        >${esc(c.description)}</textarea>
      </div>

      <div>
        <label class="lbl">
          Syarat lomba (satu syarat per baris)
        </label>
        <textarea
          class="input"
          name="requirements"
        >${esc(c.requirements)}</textarea>
      </div>

      <div>
        <div class="flex items-center justify-between mb-1">
          <label class="lbl !mb-0">
            Tahapan lomba (urut dari awal)
          </label>

          <div class="flex gap-1">
            <button
              type="button"
              class="btn btn-ghost btn-sm"
              data-act="stage-tpl"
            >Isi contoh</button>

            <button
              type="button"
              class="btn btn-soft btn-sm"
              data-act="stage-add"
            >+ Tahap</button>
          </div>
        </div>

        <div id="stageRows" class="space-y-2">
          ${stages.map(stageRow).join('')}
        </div>
      </div>

      <div class="flex gap-2 justify-end pt-2">
        <button
          type="button"
          class="btn btn-soft"
          ${id ? `data-act="open-comp" data-id="${id}"` : 'data-act="close"'}
        >Batal</button>

        <button class="btn btn-primary">Simpan</button>
      </div>
    </form>
  `, true);
}

async function saveComp(form) {
  assertAdmin();

  const f = Object.fromEntries(new FormData(form));

  const payload = {
    title: f.title.trim(),
    level: f.level,
    organizer: f.organizer,
    category: f.category,
    theme: f.theme,
    summary: f.summary,
    description: f.description,
    requirements: f.requirements,
    link: f.link,
    registration_deadline: f.registration_deadline || null,
    submission_deadline: f.submission_deadline || null
  };

  // Kolom repo_url harus ada di database (lihat migration-github.sql).
  // Dikirim hanya bila diisi, atau bila kolomnya memang sudah ada.
  const repo = parseRepo(f.repo_url);

  if (String(f.repo_url || '').trim() && !repo) {
    throw new Error(
      'Tautan repo GitHub tidak valid. Contoh: https://github.com/pemilik/nama-repo'
    );
  }

  const repoColumnExists = S.comps.some(x => 'repo_url' in x);

  if (repo) {
    payload.repo_url = repo.url;
  } else if (repoColumnExists) {
    payload.repo_url = null;
  }

  let id = form.dataset.id;

  if (id) {
    await run(
      sb.from('competitions').update(payload).eq('id', id)
    );
  } else {
    id = (
      await run(
        sb.from('competitions')
          .insert(payload)
          .select()
          .single()
      )
    ).id;
  }

  const keep = [];

  const rows = $$('.stage-row', form)
    .filter(r => $('[name=sname]', r).value.trim());

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const sid = r.dataset.id;

    const d = {
      competition_id: id,
      name: $('[name=sname]', r).value.trim(),
      stage_date: $('[name=sdate]', r).value || null,
      position: i
    };

    if (sid) {
      await run(
        sb.from('competition_stages')
          .update(d)
          .eq('id', sid)
      );

      await run(
        sb.from('timeline_events')
          .update({
            title: d.name,
            event_date: d.stage_date
          })
          .eq('stage_id', sid)
      );

      keep.push(sid);
    } else {
      keep.push(
        (
          await run(
            sb.from('competition_stages')
              .insert(d)
              .select()
              .single()
          )
        ).id
      );
    }
  }

  const old = stagesOf(id)
    .map(s => s.id)
    .filter(x => !keep.includes(x));

  if (old.length) {
    await run(
      sb.from('competition_stages')
        .delete()
        .in('id', old)
    );
  }

  toast('✅ Lomba tersimpan');

  await loadAll();
  renderAll();
  showComp(id);
}

/* --- alur lolos / gugur otomatis --- */
async function partAdd(compId, teamId) {
  assertAdmin();

  const first = stagesOf(compId)[0];

  const p = await run(
    sb.from('participations')
      .insert({
        team_id: teamId,
        competition_id: compId,
        current_stage_id: first?.id || null
      })
      .select()
      .single()
  );

  if (first?.stage_date) {
    await run(
      sb.from('timeline_events').insert({
        participation_id: p.id,
        team_id: teamId,
        competition_id: compId,
        stage_id: first.id,
        title: first.name,
        event_date: first.stage_date
      })
    );
  }

  toast('✅ Tim ditandai sudah mengikuti lomba');
}

async function partLolos(pid) {
  assertAdmin();

  const p = S.parts.find(x => x.id === pid);

  if (!p) {
    throw new Error(
      'Data keikutsertaan tidak ditemukan. Muat ulang halaman.'
    );
  }

  const st = stagesOf(p.competition_id);

  const next = st[
    st.findIndex(s => s.id === p.current_stage_id) + 1
  ];

  if (!next) {
    await run(
      sb.from('participations')
        .update({ status: 'juara' })
        .eq('id', pid),
      '🏆 Selamat! Tim ditandai juara / lolos final'
    );
    return;
  }

  await run(
    sb.from('participations')
      .update({ current_stage_id: next.id })
      .eq('id', pid)
  );

  if (next.stage_date) {
    await run(
      sb.from('timeline_events').insert({
        participation_id: pid,
        team_id: p.team_id,
        competition_id: p.competition_id,
        stage_id: next.id,
        title: next.name,
        event_date: next.stage_date
      }),
      `🎉 Lolos! Timeline "${esc(next.name)}" otomatis dibuat`
    );
  } else {
    toast(
      `🎉 Lolos ke ${esc(next.name)}. Isi tanggal tahap ini lewat "Edit lomba" agar timeline otomatis terbuat.`
    );
  }
}

/* --- kelola tim (admin) --- */
function showTeams() {
  assertAdmin();
  S.view = { type: 'teams' };

  openModal(`
    <h2 class="text-xl font-extrabold mb-1">Kelola tim</h2>
    <p class="text-sm mb-4" style="color:var(--mute)">
      Tambah tim, ganti nama, dan ganti anggota kapan saja.
    </p>

    <form data-form="team-add" class="flex gap-2 mb-4">
      <input class="input" name="name" placeholder="Nama tim baru" required>
      <button class="btn btn-primary shrink-0">+ Tim</button>
    </form>

    <div class="space-y-3">
      ${S.teams.map(t => `
        <div class="rounded-xl p-3" style="background:var(--bg)">
          <div class="flex gap-2 mb-2">
            <input
              class="input font-semibold"
              data-change="team-name"
              data-id="${t.id}"
              value="${esc(t.name)}"
              aria-label="Nama tim"
            >
            <button
              class="btn btn-danger btn-sm shrink-0"
              data-act="team-del"
              data-id="${t.id}"
            >Hapus</button>
          </div>

          <div class="space-y-1.5 mb-2">
            ${membersOf(t.id).map(m => `
              <div class="flex gap-2">
                <input
                  class="input"
                  data-change="member-name"
                  data-id="${m.id}"
                  value="${esc(m.name)}"
                  aria-label="Nama anggota"
                >
                <input
                  class="input"
                  style="width:8rem"
                  data-change="member-role"
                  data-id="${m.id}"
                  value="${esc(m.role)}"
                  placeholder="Peran"
                  aria-label="Peran"
                >
                <button
                  class="btn btn-ghost btn-sm"
                  data-act="member-del"
                  data-id="${m.id}"
                  aria-label="Keluarkan anggota"
                >✕</button>
              </div>
            `).join('') || `
              <p class="text-xs" style="color:var(--mute)">
                Belum ada anggota.
              </p>
            `}
          </div>

          <form data-form="member-add" data-id="${t.id}" class="flex gap-2">
            <input class="input" name="name" placeholder="Nama anggota baru" required>
            <input class="input" style="width:8rem" name="role" placeholder="Peran">
            <button class="btn btn-soft btn-sm shrink-0">+ Anggota</button>
          </form>
        </div>
      `).join('') || `
        <p class="text-sm" style="color:var(--mute)">Belum ada tim.</p>
      `}
    </div>
  `, true);
}

/* ---------- NOTIFIKASI ---------- */
const readSet = () => {
  try {
    return new Set(JSON.parse(localStorage.getItem('notif_read') || '[]'));
  } catch (_) {
    return new Set();
  }
};

function buildNotifs() {
  const n = [];

  S.comps.forEach(c => {
    const followed = S.parts.some(
      p => p.competition_id === c.id
    );

    [
      ['registration_deadline', 'Pendaftaran segera ditutup', !followed],
      ['submission_deadline', 'Deadline pengumpulan karya', true]
    ].forEach(([k, label, on]) => {
      const d = daysLeft(c[k]);

      if (on && c[k] && d >= 0 && d <= 7) {
        n.push({
          id: `${c.id}-${k}-${c[k]}`,
          d,
          comp: c.id,
          title: `${label}: ${c.title}`,
          text: d === 0
            ? 'Berakhir hari ini!'
            : `${d} hari lagi (${fmt(c[k])})`
        });
      }
    });
  });

  S.events.forEach(e => {
    const d = daysLeft(e.event_date);

    if (e.event_date && d >= 0 && d <= 7) {
      n.push({
        id: `ev-${e.id}-${e.event_date}`,
        d,
        comp: e.competition_id,
        title: `${e.title} dimulai: ${teamName(e.team_id)}`,
        text:
          (d === 0 ? 'Hari ini!' : `${d} hari lagi (${fmt(e.event_date)})`) +
          ' · ' +
          (S.comps.find(c => c.id === e.competition_id)?.title || '')
      });
    }
  });

  return n.sort((a, b) => a.d - b.d);
}

function renderBell() {
  const list = buildNotifs();
  const read = readSet();
  const unread = list.filter(x => !read.has(x.id)).length;

  const b = $('#bellCount');
  b.textContent = unread;
  b.classList.toggle('hidden', !unread);

  $('#notifPanel').innerHTML = `
    <div
      class="flex items-center justify-between px-4 py-3 border-b"
      style="border-color:var(--line)"
    >
      <b class="font-display">Pengingat</b>
      <button class="btn btn-ghost btn-sm" data-act="notif-readall">
        Tandai dibaca
      </button>
    </div>

    <div class="max-h-[60vh] overflow-y-auto">
      ${list.map(x => `
        <button
          class="w-full text-left px-4 py-3 border-b hover:bg-[var(--panel2)] transition"
          style="border-color:var(--line);${read.has(x.id) ? 'opacity:.55' : ''}"
          data-act="notif-open"
          data-id="${esc(x.id)}"
          data-comp="${x.comp}"
        >
          <div class="flex items-start gap-2">
            <span
              class="mt-1.5 w-2 h-2 rounded-full shrink-0"
              style="background:${x.d <= 3 ? 'var(--rose)' : 'var(--amber)'}"
            ></span>
            <div>
              <div class="text-sm font-semibold leading-snug">
                ${esc(x.title)}
              </div>
              <div class="text-xs mt-0.5" style="color:var(--mute)">
                ${esc(x.text)}
              </div>
            </div>
          </div>
        </button>
      `).join('') || `
        <p class="px-4 py-8 text-sm text-center" style="color:var(--mute)">
          Tidak ada pengingat dalam 7 hari ke depan 🎉
        </p>
      `}
    </div>

    ${
      'Notification' in window && Notification.permission === 'default'
        ? `<button
            class="w-full text-xs py-2.5"
            style="color:var(--accent)"
            data-act="notif-perm"
          >Aktifkan notifikasi browser</button>`
        : ''
    }
  `;
}

function announceNotifs() {
  const read = readSet();
  const fresh = buildNotifs().filter(x => !read.has(x.id));

  if (!fresh.length) return;

  $('#bellBtn').classList.add('bell-ring');

  fresh.filter(x => x.d <= 3).slice(0, 3).forEach((x, i) => {
    setTimeout(() => {
      toast(
        `<b>${esc(x.title)}</b><br>
        <span style="color:var(--mute)">${esc(x.text)}</span>`,
        true
      );

      if (
        'Notification' in window &&
        Notification.permission === 'granted'
      ) {
        new Notification(x.title, { body: x.text });
      }
    }, 700 + i * 900);
  });
}

function markRead(ids) {
  const s = readSet();
  ids.forEach(i => s.add(i));

  try {
    localStorage.setItem('notif_read', JSON.stringify([...s]));
  } catch (_) {}

  renderBell();
}

/* ---------- EVENT: KLIK ---------- */
document.addEventListener('click', async e => {
  const el = e.target.closest('[data-act]');

  if (!el) {
    if (!e.target.closest('#notifPanel')) {
      $('#notifPanel').classList.add('hidden');
    }
    return;
  }

  const act = el.dataset.act;
  const id = el.dataset.id;

  const adminOnlyActions = new Set([
    'new-comp', 'edit-comp', 'teams',
    'stage-add', 'stage-del', 'stage-tpl',
    'del-comp', 'part-lolos', 'part-gugur',
    'part-del', 'team-del', 'member-del',
    'gh-import'
  ]);

  if (adminOnlyActions.has(act) && !isAdmin()) {
    toast(
      '⚠️ Akses ditolak. Hanya admin yang dapat melakukan tindakan ini.',
      true
    );
    return;
  }

  if (act === 'backdrop') {
    if (e.target === el) closeModal();
    return;
  }

  if (
    act !== 'bell' &&
    act !== 'notif-perm' &&
    !el.closest('#notifPanel')
  ) {
    $('#notifPanel').classList.add('hidden');
  }

  try {
    switch (act) {
      case 'auth-tab':
        setAuthTab(el.dataset.tab);
        break;

      case 'logout':
        await sb.auth.signOut();
        break;

      case 'toggle-side':
        $('#side').classList.toggle('hidden');
        break;

      case 'close':
        closeModal();
        break;

      case 'bell':
        $('#notifPanel').classList.toggle('hidden');
        break;

      case 'notif-readall':
        markRead(buildNotifs().map(x => x.id));
        break;

      case 'notif-perm':
        await Notification.requestPermission();
        renderBell();
        break;

      case 'notif-open':
        markRead([id]);
        $('#notifPanel').classList.add('hidden');
        showComp(el.dataset.comp);
        break;

      case 'team-filter':
        S.f.team = id || '';
        renderTeams();
        renderTimeline();
        break;

      case 'sort':
        S.desc = !S.desc;
        renderTimeline();
        break;

      case 'open-comp':
        showComp(id);
        break;

      case 'new-comp':
        showCompForm();
        break;

      case 'edit-comp':
        showCompForm(id);
        break;

      case 'teams':
        showTeams();
        break;

      case 'gh-import':
        await importFromRepo();
        break;

      case 'stage-add':
        $('#stageRows').insertAdjacentHTML('beforeend', stageRow());
        break;

      case 'stage-del':
        el.closest('.stage-row').remove();
        break;

      case 'stage-tpl':
        $('#stageRows').innerHTML =
          ['Penyisihan', 'Semifinal', 'Final']
            .map(n => stageRow({ name: n }))
            .join('');
        break;

      case 'del-comp':
        if (confirm(
          'Hapus lomba ini beserta semua tahap dan data tim yang mengikutinya?'
        )) {
          await run(
            sb.from('competitions').delete().eq('id', id),
            'Lomba dihapus'
          );
          closeModal();
          await reload();
        }
        break;

      case 'part-lolos':
        await partLolos(id);
        await reload();
        break;

      case 'part-gugur':
        if (confirm('Tandai tim ini gugur di lomba ini?')) {
          await run(
            sb.from('participations')
              .update({ status: 'gugur' })
              .eq('id', id),
            'Tim ditandai gugur'
          );
          await reload();
        }
        break;

      case 'part-del':
        if (confirm(
          'Batalkan keikutsertaan tim ini? Timeline tahap lanjutnya ikut terhapus.'
        )) {
          await run(
            sb.from('participations').delete().eq('id', id)
          );
          await reload();
        }
        break;

      case 'team-del':
        if (confirm(
          'Hapus tim ini beserta anggota dan keikutsertaannya?'
        )) {
          await run(
            sb.from('teams').delete().eq('id', id)
          );

          if (S.f.team === id) S.f.team = '';

          await reload();
        }
        break;

      case 'member-del':
        await run(
          sb.from('team_members').delete().eq('id', id)
        );
        await reload();
        break;
    }
  } catch (err) {
    // Error dari run() sudah ditampilkan lewat toast.
    // Error lain (mis. assertAdmin) ditampilkan di sini.
    if (err && !err.code && err.message) {
      toast(`⚠️ ${esc(err.message)}`, true);
    }
  }
});

document.addEventListener('keydown', e => {
  if (e.key === 'Escape') closeModal();

  if (
    e.key === 'Enter' &&
    e.target.matches('.tl-card')
  ) {
    e.target.click();
  }
});

/* ---------- EVENT: FORM & INPUT ---------- */
document.addEventListener('submit', async e => {
  const form = e.target.closest('[data-form]');
  if (!form) return;

  e.preventDefault();

  const f = Object.fromEntries(new FormData(form));
  const id = form.dataset.id;

  if (
    ['comp', 'part-add', 'team-add', 'member-add']
      .includes(form.dataset.form) &&
    !isAdmin()
  ) {
    toast(
      '⚠️ Akses ditolak. Hanya admin yang dapat melakukan tindakan ini.',
      true
    );
    return;
  }

  try {
    switch (form.dataset.form) {
      case 'auth':
        await handleAuth(form);
        return;

      case 'comp':
        await saveComp(form);
        return;

      case 'part-add':
        await partAdd(id, f.team);
        break;

      case 'team-add':
        await run(
          sb.from('teams').insert({ name: f.name.trim() }),
          'Tim ditambahkan'
        );
        break;

      case 'member-add':
        await run(
          sb.from('team_members').insert({
            team_id: id,
            name: f.name.trim(),
            role: f.role || null
          }),
          'Anggota ditambahkan'
        );
        break;
    }

    await reload();
  } catch (err) {
    if (err && !err.code && err.message) {
      toast(`⚠️ ${esc(err.message)}`, true);
    }
  }
});

document.addEventListener('change', async e => {
  const el = e.target.closest('[data-change]');
  if (!el) return;

  const v = el.value.trim();
  const id = el.dataset.id;

  if (!isAdmin()) {
    toast(
      '⚠️ Akses ditolak. Hanya admin yang dapat mengubah data tim.',
      true
    );
    return;
  }

  try {
    if (el.dataset.change === 'team-name' && v) {
      await run(
        sb.from('teams').update({ name: v }).eq('id', id),
        'Nama tim diperbarui'
      );
    }

    if (el.dataset.change === 'member-name' && v) {
      await run(
        sb.from('team_members').update({ name: v }).eq('id', id),
        'Anggota diperbarui'
      );
    }

    if (el.dataset.change === 'member-role') {
      await run(
        sb.from('team_members')
          .update({ role: v || null })
          .eq('id', id),
        'Peran diperbarui'
      );
    }

    await loadAll();
    renderAll();
  } catch (_) {}
});

// Enter di kolom repo = ambil data, bukan kirim formulir.
document.addEventListener('keydown', e => {
  if (e.key === 'Enter' && e.target?.name === 'repo_url') {
    e.preventDefault();
    if (isAdmin()) importFromRepo();
  }
});

$('#fQ').addEventListener('input', e => {
  S.f.q = e.target.value;
  renderTimeline();
});

$('#fLevel').addEventListener('change', e => {
  S.f.level = e.target.value;
  renderTimeline();
});

$('#fStatus').addEventListener('change', e => {
  S.f.status = e.target.value;
  renderTimeline();
});

/* ---------- MULAI ---------- */
(async () => {
  try {
    const { data, error } = await sb.auth.getSession();

    if (error) throw error;

    if (
      data.session?.user &&
      activeBootId !== data.session.user.id
    ) {
      activeBootId = data.session.user.id;
      await boot(data.session.user);
    } else if (!data.session) {
      showAuth();
    }
  } catch (error) {
    if (error?.table || S.user) {
      showBootError(error);
      return;
    }

    activeBootId = null;
    showAuth();

    const msg = $('#authMsg');
    msg.textContent =
      `Gagal memeriksa sesi: ${errorText(error) || error?.message}`;
    msg.classList.remove('hidden');

    console.error(
      '[Jalur Lomba] Pemeriksaan sesi gagal:',
      error
    );
  }
})();