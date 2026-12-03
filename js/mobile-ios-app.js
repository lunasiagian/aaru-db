import {
  createInviteLink,
  fetchPartnerAccount,
  getCachedAccountSession,
  isOfflineMode,
  loginAccount,
  logoutAccount,
  registerWithInvite,
  restoreAccountSession,
  saveAccountSection,
  setReadOnlyViewState,
  validateInviteToken
} from './api.js?v=20261128p134';
import { renderAssetIcon, renderGachaSplash } from './assets.js?v=20261127p120';
import {
  ensureCharacterKitAndStats,
  ensureWeaponStats,
  getAllCharacterKeys,
  getAllWeaponKeys,
  getArtifactIcon,
  getCatalogStatus,
  getCharacterKit,
  getCharacterMeta,
  getDomainScheduleForDay,
  getMaterialDetails,
  getMaterialMeta,
  getWeaponMeta,
  getWeaponStats,
  getWeaponsIndex,
  loadCatalog,
  normalizeAssetKey,
  refreshLiveCatalog
} from './catalog.js?v=20261127p113';
import {
  calcMoraStrategy,
  calcResinAllocationSummary,
  calcSpareReserves,
  calcTargetReadinessPct,
  calcTargetTelemetry,
  calcWishGoalProjection,
  calculatePrioritySharedPool,
  calculateTwoPassMilestonePlan,
  calculateWaterfallPrefarm,
  getPatchCalendarInfo,
  sortAndLabelPrefarmQueue
} from './calculations.js?v=20261203p153';
import { computeCharacterCombatStats, getArtifactMainStatValue } from './build-science.js?v=20261127p114';
import {
  MAX_LOADOUTS_PER_CHAR,
  createLoadoutSnapshot,
  deleteCharLoadout,
  getCharLoadouts,
  renameCharLoadout,
  resolveLoadoutProvenance,
  upsertCharLoadout
} from './artifact-loadouts.js?v=20261202p145';
import { commitGoodImport, computeGoodImportDiff, validateGoodV3 } from './good-importer.js?v=20261128p134';
import { MOCK_ACCOUNTS, cloneMockAccount } from './mock-data.js';

const SESSION_KEY = 'genshin_sheet_session_v1';
const TAB_TITLES = {
  hud: 'Today',
  prefarm: 'Prefarm',
  roster: 'Characters',
  armory: 'Armory',
  teams: 'Teams'
};

const state = {
  sessionUser: null,
  ownAccount: null,
  partnerAccount: null,
  partnerUser: null,
  viewingPartner: false,
  visibleUsers: [],
  isPreviewDemo: false,
  serverId: 'NA',
  activeTab: 'hud',
  pushedView: null, // { type: 'dossier', charKey } | { type: 'vault' }
  todayDomainsExpanded: false,
  todayFocusedId: null,
  rosterSearch: '',
  rosterOwnership: 'owned',
  rosterElement: 'All',
  rosterRarity: 'All',
  rosterWeapon: 'All',
  armorySearch: '',
  armoryOwnership: 'owned',
  armoryCustody: 'all',
  armoryRarity: 'All',
  armoryType: 'All',
  armoryLayout: (() => {
    try { return localStorage.getItem('aaru_mobile_armory_mode') || 'list'; } catch { return 'list'; }
  })(),
  vaultSearch: '',
  vaultCategory: 'All',
  selectedLoadoutByChar: {},
  prefarmSaveTimer: null
};

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const debounce = (fn, ms = 120) => {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
};

const formatCompact = (n) => {
  const num = Number(n) || 0;
  if (Math.abs(num) >= 1_000_000) return `${(num / 1_000_000).toFixed(2)}M`;
  if (Math.abs(num) >= 10_000) return `${(num / 1_000).toFixed(1)}K`;
  return Math.round(num).toLocaleString();
};

const splitPascal = (s) =>
  String(s || '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1 $2')
    .trim();

const STAT_LABELS = {
  hp: 'HP',
  hp_: 'HP%',
  atk: 'ATK',
  atk_: 'ATK%',
  def: 'DEF',
  def_: 'DEF%',
  eleMas: 'EM',
  enerRech_: 'ER%',
  critRate_: 'CRIT Rate',
  critDMG_: 'CRIT DMG',
  heal_: 'Healing%',
  pyro_dmg_: 'Pyro DMG%',
  hydro_dmg_: 'Hydro DMG%',
  electro_dmg_: 'Electro DMG%',
  cryo_dmg_: 'Cryo DMG%',
  anemo_dmg_: 'Anemo DMG%',
  geo_dmg_: 'Geo DMG%',
  dendro_dmg_: 'Dendro DMG%',
  physical_dmg_: 'Phys DMG%'
};

const shortStat = (k) => STAT_LABELS[k] || String(k || '');
const fmtStatVal = (k, v) => {
  const n = Number(v) || 0;
  return k === 'hp' || k === 'atk' || k === 'def' || k === 'eleMas' ? `${Math.round(n)}` : `${n.toFixed(1)}%`;
};

const getActiveAccount = () => (state.viewingPartner ? state.partnerAccount : state.ownAccount);
const isReadOnly = () => Boolean(state.viewingPartner);
const isAdminUser = () =>
  String(state.sessionUser || state.ownAccount?.user || '').trim().toLowerCase() === 'almondeluna';

function classifyMatCategory(meta, key) {
  const raw = String(meta?.category || '').toLowerCase();
  const k = String(key || '').toLowerCase();
  if (raw.includes('talent') || /teachings|guide|philosophies/.test(k)) return 'Talent Books';
  if (raw.includes('weapon')) return 'Weapon Mats';
  if (raw.includes('weekly') || raw.includes('trounce')) return 'Weekly Boss';
  if (raw.includes('boss')) return 'Boss Drops';
  if (raw.includes('local') || raw.includes('specialty')) return 'Local Specialties';
  if (raw.includes('gem') || /sliver|fragment|chunk|gemstone/.test(k)) return 'Gems';
  return 'Enemy Drops';
}

/* ---------- Toast, Loading Overlay & Bottom Sheet Manager ---------- */
let toastTimer = null;
function showToast(message, { isError = false, duration = 3000 } = {}) {
  let el = document.getElementById('ios-toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'ios-toast';
    el.className = 'ios-toast';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    document.body.appendChild(el);
  }
  const err = isError || /failed|expired|unauthorized|error/i.test(String(message || ''));
  el.textContent = message;
  el.classList.toggle('is-error', err);
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, err ? Math.max(duration, 4600) : duration);
}

function showLoading(msg = 'Loading archive...') {
  let el = document.getElementById('ios-loading-overlay');
  if (!el) {
    el = document.createElement('div');
    el.id = 'ios-loading-overlay';
    el.className = 'ios-loading-overlay';
    el.setAttribute('role', 'status');
    el.innerHTML = `<div class="ios-loading-card"><span class="ios-spinner" aria-hidden="true"></span><span class="ios-loading-msg"></span></div>`;
    document.body.appendChild(el);
  }
  el.querySelector('.ios-loading-msg').textContent = msg;
  el.hidden = false;
}

function hideLoading() {
  const el = document.getElementById('ios-loading-overlay');
  if (el) el.hidden = true;
}

let activeSheetBackdrop = null;
let lastSheetTrigger = null;
let sheetKeyHandler = null;

function closeSheet() {
  if (sheetKeyHandler) {
    document.removeEventListener('keydown', sheetKeyHandler);
    sheetKeyHandler = null;
  }
  if (activeSheetBackdrop) {
    activeSheetBackdrop.remove();
    activeSheetBackdrop = null;
  }
  const trigger = lastSheetTrigger;
  lastSheetTrigger = null;
  if (trigger && document.body.contains(trigger)) {
    trigger.focus?.({ preventScroll: true });
  }
}

function openSheet({ title, html, onMount }) {
  const triggerEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  closeSheet();
  lastSheetTrigger = triggerEl;
  const backdrop = document.createElement('div');
  backdrop.className = 'ios-sheet-backdrop';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');
  backdrop.setAttribute('aria-labelledby', 'ios-sheet-title');
  backdrop.innerHTML = `
    <div class="ios-sheet">
      <div class="ios-sheet-handle" aria-hidden="true"></div>
      <div class="ios-sheet-head">
        <h2 id="ios-sheet-title" class="ios-sheet-title">${esc(title)}</h2>
        <button type="button" class="ios-sheet-close" aria-label="Close">✕</button>
      </div>
      <div class="ios-sheet-body">${html}</div>
    </div>
  `;
  document.body.appendChild(backdrop);
  activeSheetBackdrop = backdrop;

  const sheet = backdrop.querySelector('.ios-sheet');
  const body = backdrop.querySelector('.ios-sheet-body');
  const closeBtn = backdrop.querySelector('.ios-sheet-close');
  closeBtn?.addEventListener('click', closeSheet);
  backdrop.addEventListener('click', (e) => { if (e.target === backdrop) closeSheet(); });

  sheetKeyHandler = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeSheet();
    }
  };
  document.addEventListener('keydown', sheetKeyHandler);

  // Swipe down to dismiss with full touchcancel cleanup
  let startY = 0;
  let dragging = false;
  let deltaY = 0;
  const finishDrag = (dismiss) => {
    if (!dragging) return;
    dragging = false;
    sheet.classList.remove('is-dragging');
    sheet.style.transform = '';
    if (dismiss) closeSheet();
    deltaY = 0;
  };
  sheet.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) return;
    const onHead = Boolean(e.target.closest('.ios-sheet-head, .ios-sheet-handle'));
    if (onHead || body.scrollTop <= 0) {
      startY = e.touches[0].clientY;
      deltaY = 0;
      dragging = true;
    }
  }, { passive: true });
  sheet.addEventListener('touchmove', (e) => {
    if (!dragging || e.touches.length !== 1) return;
    const dy = e.touches[0].clientY - startY;
    if (dy > 6) {
      deltaY = dy;
      sheet.classList.add('is-dragging');
      sheet.style.transform = `translate3d(0, ${dy}px, 0)`;
    }
  }, { passive: true });
  sheet.addEventListener('touchend', () => finishDrag(deltaY > 82), { passive: true });
  sheet.addEventListener('touchcancel', () => finishDrag(false), { passive: true });

  body.scrollTop = 0;
  if (typeof onMount === 'function') onMount(body, backdrop);
  closeBtn?.focus({ preventScroll: true });
}

/* ---------- Session Persistence & Expiry ---------- */
const isSessionExpiredError = (err) => /unauthorized|session expired|missing session token/i.test(String(err?.message || ''));

function handleSessionExpired(reason = 'Your session expired (6h limit). Please sign in again.') {
  const prev = state.sessionUser || '';
  state.sessionUser = null;
  state.ownAccount = null;
  state.partnerAccount = null;
  state.partnerUser = null;
  state.viewingPartner = false;
  state.pushedView = null;
  setReadOnlyViewState(false);
  logoutAccount();
  try {
    localStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(SESSION_KEY);
  } catch { /* ignore */ }
  closeSheet();
  renderAuthScreen(prev, reason);
  showToast(reason, { isError: true });
}

async function commitPrefarmQueue(nextQueue, debounceMs = 0) {
  const account = getActiveAccount();
  if (!account || isReadOnly()) return;
  account.prefarmQueue = nextQueue;
  renderApp();
  if (state.isPreviewDemo) return;
  const persist = async () => {
    try {
      await saveAccountSection(state.sessionUser, 'prefarmQueue', account.prefarmQueue);
    } catch (err) {
      if (isSessionExpiredError(err)) return handleSessionExpired();
      showToast(`Prefarm save failed: ${err.message}`, { isError: true });
    }
  };
  clearTimeout(state.prefarmSaveTimer);
  if (debounceMs > 0) state.prefarmSaveTimer = setTimeout(persist, debounceMs);
  else persist();
}

async function commitInventoryCount(key, count) {
  const account = getActiveAccount();
  if (!account || isReadOnly()) return;
  const clean = Math.max(0, Number(count || 0));
  const prev = account.inventory?.[key];
  account.inventory = account.inventory || {};
  account.inventory[key] = prev && typeof prev === 'object' ? { ...prev, count: clean } : { count: clean };
  if (state.isPreviewDemo) return;
  try {
    await saveAccountSection(state.sessionUser, 'inventory', account.inventory);
  } catch (err) {
    if (isSessionExpiredError(err)) return handleSessionExpired();
    showToast(`Vault save failed: ${err.message}`, { isError: true });
  }
}

async function refreshLiveAccount() {
  if (state.isPreviewDemo || isOfflineMode() || !state.sessionUser) {
    renderApp();
    showToast('Archive refreshed');
    return;
  }
  try {
    if (state.viewingPartner && state.partnerUser) {
      const res = await fetchPartnerAccount(state.partnerUser);
      state.partnerAccount = res?.account || res;
    } else {
      const fresh = await restoreAccountSession(state.sessionUser);
      if (fresh?.account) applySessionData(fresh, false);
    }
    renderApp();
    showToast('Archive synced');
  } catch (err) {
    if (isSessionExpiredError(err)) return handleSessionExpired();
    showToast(`Refresh failed: ${err.message}`, { isError: true });
  }
}

/* ---------- Auth Screen ---------- */
function renderAuthScreen(prefillUser = '', errorMsg = '') {
  const root = document.getElementById('ios-app');
  if (!root) return;
  shellMounted = false;
  root.hidden = false;
  root.innerHTML = `
    <main class="ios-auth-screen">
      <section class="ios-auth-card">
        <div class="ios-auth-brand">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
            <circle cx="12" cy="12" r="9.5" opacity="0.5"/>
            <polygon points="12 3 20 12 12 21 4 12"/>
            <circle cx="12" cy="12" r="2" fill="currentColor"/>
          </svg>
          <span>AARUDB</span>
        </div>
        <h1 class="ios-auth-title">Sign in to your archive</h1>
        <p class="text-muted" style="margin:0;font-size:14px;">Syncs with your GOOD v3 scans, prefarm queue, and partner rosters.</p>
        <form id="ios-login-form" style="display:flex;flex-direction:column;gap:12px;">
          <label class="ios-field">
            <span class="ios-field-label">Username</span>
            <input id="ios-user" class="ios-input" type="text" autocomplete="username" placeholder="Enter username" value="${esc(prefillUser)}" required />
          </label>
          <label class="ios-field">
            <span class="ios-field-label">Password</span>
            <input id="ios-pass" class="ios-input" type="password" autocomplete="current-password" placeholder="Enter password" />
          </label>
          <div id="ios-login-err" class="text-coral" style="font-size:13px;min-height:18px;" role="alert">${esc(errorMsg)}</div>
          <button type="submit" id="ios-login-btn" class="ios-btn ios-btn-primary">Sign In</button>
        </form>
      </section>
    </main>
  `;
  document.getElementById('ios-login-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const user = document.getElementById('ios-user').value.trim();
    const pass = document.getElementById('ios-pass').value;
    const btn = document.getElementById('ios-login-btn');
    const errEl = document.getElementById('ios-login-err');
    errEl.textContent = '';
    btn.disabled = true;
    btn.textContent = 'Signing in...';
    try {
      state.isPreviewDemo = false;
      const res = await loginAccount(user, pass);
      const userKey = res.account?.user || res.user || user;
      try {
        localStorage.setItem(SESSION_KEY, JSON.stringify({ user: userKey }));
        sessionStorage.setItem(SESSION_KEY, JSON.stringify({ user: userKey }));
      } catch { /* ignore */ }
      applySessionData(res, true);
    } catch (err) {
      errEl.textContent = err.message;
    } finally {
      btn.disabled = false;
      btn.textContent = 'Sign In';
    }
  });
}

function applySessionData(res, doRender = true) {
  state.ownAccount = res.account || res;
  state.sessionUser = state.ownAccount?.user || res.user || state.sessionUser;
  state.visibleUsers = Array.isArray(res.visibleUsers) ? res.visibleUsers : [state.sessionUser];
  try {
    const savedServer = localStorage.getItem(`aaru_server_${state.sessionUser}`);
    if (savedServer) state.serverId = savedServer;
  } catch { /* ignore */ }
  if (doRender) renderApp();
}

/* ---------- Shared Sheets (Material, Weapon, Profile, GOOD Import) ---------- */
async function openMaterialSheet(matKey, neededTotal = 0) {
  const account = getActiveAccount();
  const meta = getMaterialMeta(matKey);
  const name = meta?.name || splitPascal(matKey);
  const rawInv = account?.inventory?.[matKey];
  let owned = typeof rawInv === 'number' ? rawInv : Number(rawInv?.count ?? rawInv?.raw_count ?? 0) || 0;
  const rarity = Number(meta?.rarity) || 3;
  const cat = classifyMatCategory(meta, matKey);

  const renderContent = (details, loading = false) => {
    const desc = String(details?.description || (loading ? 'Loading archive entry...' : 'No archive description available.'))
      .replace(/\\n/g, '\n')
      .replace(/<\/?(?:color|i|b)[^>]*>/gi, '')
      .trim();
    const sources = (Array.isArray(details?.sources) ? details.sources : [])
      .map((s) => (/^Placeholder\s*[-–]\s*Craftable/i.test(String(s)) ? 'Crafted at Alchemy Bench' : String(s).replace(/\\n/g, ' ').trim()))
      .filter(Boolean);
    const net = owned - neededTotal;

    return `
      <div style="display:flex;align-items:center;gap:14px;">
        ${renderAssetIcon('materials', matKey, name, 'icon-md')}
        <div style="min-width:0;flex:1;">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <span class="ios-badge">${esc(cat)}</span>
            <span class="num text-gold">${'★'.repeat(Math.max(1, Math.min(5, rarity)))}</span>
          </div>
          ${neededTotal > 0 ? `<div class="num ${net < 0 ? 'text-coral' : 'text-mint'}" style="font-size:13px;margin-top:4px;">${net < 0 ? `Need ${Math.abs(net).toLocaleString()} more` : 'Queue covered ✓'}</div>` : ''}
        </div>
      </div>
      <div class="ios-card" style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
        <span class="text-muted" style="font-size:13px;font-weight:600;">In Bag</span>
        <div style="display:flex;align-items:center;gap:8px;">
          <input type="number" min="0" id="ios-mat-inp" class="ios-input num" style="width:96px;text-align:center;min-height:40px;padding:6px;" value="${owned}" ${isReadOnly() ? 'disabled' : ''} />
          ${!isReadOnly() ? `<button type="button" class="ios-step-btn num" data-mat-d="1">+1</button><button type="button" class="ios-step-btn num" data-mat-d="10">+10</button>` : ''}
        </div>
      </div>
      <p class="text-muted" style="margin:0;font-size:14px;line-height:1.5;">${esc(desc)}</p>
      ${sources.length ? `<div class="ios-card"><div class="ios-field-label" style="margin-bottom:8px;">Where to Gather</div><ul style="margin:0;padding-left:18px;display:flex;flex-direction:column;gap:5px;font-size:13.5px;">${sources.map((s) => `<li>${esc(s)}</li>`).join('')}</ul></div>` : ''}
    `;
  };

  const bindEdit = (body) => {
    const inp = body.querySelector('#ios-mat-inp');
    inp?.addEventListener('change', async () => {
      owned = Math.max(0, Number(inp.value || 0));
      await commitInventoryCount(matKey, owned);
      renderApp();
    });
    body.querySelectorAll('[data-mat-d]').forEach((b) =>
      b.addEventListener('click', async () => {
        owned = Math.max(0, owned + Number(b.dataset.matD || 1));
        if (inp) inp.value = String(owned);
        await commitInventoryCount(matKey, owned);
        renderApp();
      })
    );
  };

  let bodyRef = null;
  openSheet({
    title: name,
    html: renderContent(null, true),
    onMount: (b) => { bodyRef = b; bindEdit(b); }
  });
  const details = await getMaterialDetails(matKey);
  if (bodyRef && document.body.contains(bodyRef)) {
    bodyRef.innerHTML = renderContent(details, false);
    bindEdit(bodyRef);
  }
}

async function openWeaponSheet(w, list = null, index = -1) {
  const meta = getWeaponMeta(w.key);
  const wepIdxRaw = getWeaponsIndex();
  const wepIdxList = Array.isArray(wepIdxRaw) ? wepIdxRaw : Array.isArray(wepIdxRaw?.weapons) ? wepIdxRaw.weapons : [];
  const idxEntry = wepIdxList.find((x) => normalizeAssetKey(x.key) === normalizeAssetKey(w.key)) || null;
  const isOwned = w.owned !== false;
  let activeRef = Math.max(1, Math.min(5, Number(w.refinement) || 1));
  let siblingsExpanded = false;
  const holderName = isOwned && w.location ? getCharacterMeta(w.location).name : '';
  const rar = Number(meta.rarity || idxEntry?.rarity) || 4;
  const allOwnedWeps = getActiveAccount()?.weapons || [];
  const rawSiblings = isOwned
    ? allOwnedWeps
        .filter((ow) => ow.key === w.key && ow !== w && !(ow.id && w.id && ow.id === w.id))
        .map((ow) => {
          const listIdx = Array.isArray(list)
            ? list.findIndex((item) => item === ow || (item.id && ow.id && item.id === ow.id) || (item.key === ow.key && item.level === ow.level && item.refinement === ow.refinement && item.location === ow.location))
            : -1;
          return { ow, listIdx };
        })
    : [];

  const MAX_VISIBLE_SIB_CHIPS = 3;
  const buildSiblingsCard = () => {
    if (!rawSiblings.length) return '';
    const spareVaultCount = rawSiblings.filter(({ ow }) => !ow.location).length;
    const equippedEntries = rawSiblings
      .filter(({ ow }) => Boolean(ow.location))
      .map(({ ow, listIdx }) => ({
        isVault: false,
        count: 1,
        level: Number(ow.level) || 1,
        refinement: Number(ow.refinement) || 1,
        locName: getCharacterMeta(ow.location).name,
        ow,
        listIdx
      }))
      .sort((a, b) => b.level - a.level || b.refinement - a.refinement || a.locName.localeCompare(b.locName));

    const vaultMap = new Map();
    rawSiblings
      .filter(({ ow }) => !ow.location)
      .sort((a, b) => (Number(b.ow.level) || 1) - (Number(a.ow.level) || 1) || (Number(b.ow.refinement) || 1) - (Number(a.ow.refinement) || 1))
      .forEach(({ ow, listIdx }) => {
        const level = Number(ow.level) || 1;
        const refinement = Number(ow.refinement) || 1;
        const key = `${level}:${refinement}`;
        const existing = vaultMap.get(key);
        if (existing) {
          existing.count += 1;
          if (existing.listIdx < 0 && listIdx >= 0) existing.listIdx = listIdx;
        } else {
          vaultMap.set(key, { isVault: true, count: 1, level, refinement, locName: 'In Vault', ow, listIdx });
        }
      });

    const grouped = [...equippedEntries, ...vaultMap.values()];
    const canCollapse = grouped.length > MAX_VISIBLE_SIB_CHIPS;
    const visible = canCollapse && !siblingsExpanded ? grouped.slice(0, MAX_VISIBLE_SIB_CHIPS) : grouped;
    currentGroupedSiblings = visible;
    const hiddenCount = grouped.length - visible.length;
    const headlineTxt = spareVaultCount > 0 ? `${spareVaultCount} spare in Vault` : 'All other copies equipped';

    return `
      <div class="ios-card">
        <div class="ios-siblings-head">
          <span class="ios-field-label">Other Copies</span>
          <span class="num ${spareVaultCount > 0 ? 'text-gold' : 'text-muted'}" style="font-size:12.5px;font-weight:700;">${esc(headlineTxt)}</span>
        </div>
        <div class="ios-siblings-wrap">
          ${visible
            .map((g, gIdx) => {
              const prefix = g.count > 1 ? `${g.count}× ` : '';
              const label = `${prefix}Lv.${g.level} · R${g.refinement} · ${g.locName}`;
              return `<button type="button" class="ios-sibling-chip num${g.count > 1 ? ' is-grouped' : ''}" data-ios-sib="${gIdx}">${esc(label)} →</button>`;
            })
            .join('')}
          ${
            canCollapse
              ? `<button type="button" class="ios-sibling-toggle num" id="ios-sib-toggle">${siblingsExpanded ? 'Show less' : `See all (+${hiddenCount} more)`}</button>`
              : ''
          }
        </div>
      </div>
    `;
  };
  let currentGroupedSiblings = [];

  const buildBody = (stats, loading = false) => {
    const lv90 = stats?.lv90 || null;
    const atkVal = lv90?.atk || (idxEntry?.baseAtk90 ? Math.round(idxEntry.baseAtk90) : null);
    const subKey = lv90?.subKey || idxEntry?.substatKey || idxEntry?.subStat || '';
    const subVal = lv90?.subVal ?? idxEntry?.substatVal90 ?? idxEntry?.subVal90 ?? 0;
    const statLine = atkVal ? `${atkVal} ATK${subKey ? ` · ${shortStat(subKey)} ${fmtStatVal(subKey, subVal)}` : ''}` : '';
    const upgrades = stats?.passiveUpgrades || [];
    const passiveDesc = (upgrades[activeRef - 1] || stats?.passiveDesc || '')
      .replace(/<[^>]+>/g, '')
      .replace(/\\n/g, '\n');

    return `
      <div class="ios-card" style="display:flex;align-items:center;gap:14px;">
        <div style="width:64px;height:64px;border-radius:14px;background:var(--ios-bg);border:0.5px solid var(--ios-gold-line);display:flex;align-items:center;justify-content:center;flex-shrink:0;">
          ${renderAssetIcon('weapons', w.key, meta.name, 'icon-md')}
        </div>
        <div style="min-width:0;flex:1;display:flex;flex-direction:column;gap:4px;">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <span class="ios-star-pill num" data-rarity="${rar}">${rar}★</span>
            <span class="num" style="font-size:14px;font-weight:700;">${isOwned ? `LV.${w.level || 1} · R${w.refinement || 1}` : 'ARCHIVE'}</span>
          </div>
          ${statLine ? `<div class="num text-cyan" style="font-size:14px;font-weight:600;">${esc(statLine)}</div>` : ''}
          ${
            isOwned
              ? holderName
                ? `<button type="button" class="ios-btn ios-btn-secondary ios-btn-sm" data-wep-holder="${esc(w.location)}" style="align-self:flex-start;margin-top:2px;color:var(--ios-cyan);">Held by ${esc(holderName)} →</button>`
                : `<span class="ios-badge num text-amber" style="align-self:flex-start;">IN VAULT</span>`
              : ''
          }
        </div>
      </div>

      ${buildSiblingsCard()}

      ${
        upgrades.length > 1
          ? `<div class="ios-segmented" role="group" aria-label="Refinement Rank">
               ${upgrades.map((_, i) => `<button type="button" class="ios-seg-btn num ${activeRef === i + 1 ? 'active' : ''}" data-wref="${i + 1}" aria-pressed="${activeRef === i + 1}">R${i + 1}</button>`).join('')}
             </div>`
          : ''
      }

      ${
        loading
          ? `<div class="ios-card text-muted" style="font-size:14px;">Loading passive &amp; stats...</div>`
          : stats?.passiveName || passiveDesc
            ? `<div class="ios-card">
                 <div class="text-gold" style="font-weight:700;font-size:15px;margin-bottom:6px;">${esc(stats?.passiveName || 'Weapon Passive')}</div>
                 <p style="margin:0;font-size:14px;line-height:1.55;color:var(--ios-text-2);white-space:pre-line;">${esc(passiveDesc)}</p>
               </div>`
            : ''
      }

      <div class="ios-stat-grid">
        ${idxEntry?.originRegion ? `<div class="ios-stat-card"><span class="text-muted">Region</span><strong>${esc(idxEntry.originRegion)}</strong></div>` : ''}
        <div class="ios-stat-card"><span class="text-muted">Type</span><strong>${esc(meta.weaponType || idxEntry?.weaponType || 'Weapon')}</strong></div>
      </div>

      ${
        list && list.length > 1 && index >= 0
          ? `<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding-top:4px;">
               <button type="button" class="ios-btn ios-btn-secondary ios-btn-sm" id="ios-wep-prev">← Prev</button>
               <span class="num text-muted">${index + 1} / ${list.length}</span>
               <button type="button" class="ios-btn ios-btn-secondary ios-btn-sm" id="ios-wep-next">Next →</button>
             </div>`
          : ''
      }
    `;
  };

  let bodyRef = null;
  let loadedStats = getWeaponStats(w.key);
  const bind = (body) => {
    body.querySelectorAll('[data-wref]').forEach((b) =>
      b.addEventListener('click', () => {
        activeRef = Number(b.dataset.wref);
        body.innerHTML = buildBody(loadedStats, false);
        bind(body);
      })
    );
    body.querySelector('[data-wep-holder]')?.addEventListener('click', (e) => {
      const ck = e.currentTarget.dataset.wepHolder;
      closeSheet();
      state.activeTab = 'roster';
      state.pushedView = { type: 'dossier', charKey: ck };
      renderApp();
    });
    body.querySelector('#ios-sib-toggle')?.addEventListener('click', () => {
      siblingsExpanded = !siblingsExpanded;
      body.innerHTML = buildBody(loadedStats, false);
      bind(body);
    });
    body.querySelectorAll('[data-ios-sib]').forEach((b) =>
      b.addEventListener('click', () => {
        const entry = currentGroupedSiblings[Number(b.dataset.iosSib)];
        if (!entry) return;
        const targetWep = entry.listIdx >= 0 && Array.isArray(list) ? list[entry.listIdx] : { ...entry.ow, owned: true };
        openWeaponSheet(targetWep, list, entry.listIdx);
      })
    );
    body.querySelector('#ios-wep-prev')?.addEventListener('click', () => {
      const prev = (index - 1 + list.length) % list.length;
      openWeaponSheet(list[prev], list, prev);
    });
    body.querySelector('#ios-wep-next')?.addEventListener('click', () => {
      const next = (index + 1) % list.length;
      openWeaponSheet(list[next], list, next);
    });
  };

  openSheet({
    title: meta.name || w.key,
    html: buildBody(loadedStats, !loadedStats),
    onMount: (b) => { bodyRef = b; bind(b); }
  });

  if (!loadedStats) {
    loadedStats = await ensureWeaponStats(w.key);
    if (bodyRef && document.body.contains(bodyRef)) {
      bodyRef.innerHTML = buildBody(loadedStats, false);
      bind(bodyRef);
    }
  }
}

function openWishPlannerSheet(account) {
  const ro = isReadOnly();
  const baseWallet = account.wallet || {};
  const initProj = calcWishGoalProjection(baseWallet);
  const draft = {
    primogems: initProj.primogems,
    intertwinedFates: initProj.intertwinedFates,
    welkinDaysLeft: initProj.welkinDaysLeft,
    hasBattlePass: initProj.hasBattlePass,
    bpLevel: initProj.bpLevel,
    charPity: initProj.charPity,
    charGuaranteed: initProj.charGuaranteed,
    weaponPity: initProj.weaponPity,
    weaponFatePoints: initProj.weaponFatePoints
  };

  openSheet({
    title: 'Wish & Pity Breakdown',
    html: `
      <div class="ios-card" style="display:flex;flex-direction:column;gap:10px;">
        <div style="display:flex;justify-content:space-between;align-items:baseline;">
          <span class="ios-field-label">Liquid Pulls (${initProj.daysRemaining}d)</span>
          <strong id="ios-wp-liquid" class="num text-gold" style="font-size:18px;"></strong>
        </div>
        <div class="ios-stat-grid">
          <label class="ios-field"><span class="ios-field-label">Primogems</span><input id="iwp-primos" type="number" min="0" class="ios-input num" value="${draft.primogems}" ${ro ? 'disabled' : ''} /></label>
          <label class="ios-field"><span class="ios-field-label">Intertwined Fates</span><input id="iwp-fates" type="number" min="0" class="ios-input num" value="${draft.intertwinedFates}" ${ro ? 'disabled' : ''} /></label>
          <label class="ios-field"><span class="ios-field-label">Welkin Days Left</span><input id="iwp-welkin" type="number" min="0" max="180" class="ios-input num" value="${draft.welkinDaysLeft}" ${ro ? 'disabled' : ''} /></label>
          <label class="ios-field"><span class="ios-field-label">BP Level (1–50)</span><input id="iwp-bplvl" type="number" min="1" max="50" class="ios-input num" value="${draft.bpLevel}" ${ro ? 'disabled' : ''} /></label>
        </div>
        <label style="display:flex;align-items:center;gap:8px;font-size:13.5px;color:var(--ios-text-2);">
          <input id="iwp-bp" type="checkbox" ${draft.hasBattlePass ? 'checked' : ''} ${ro ? 'disabled' : ''} />
          <span>Gnostic Hymn active (Lv.50 = +0 remaining)</span>
        </label>
        <div id="ios-wp-income" class="num text-muted" style="font-size:12.5px;line-height:1.4;"></div>
      </div>

      <div class="ios-card" style="display:flex;flex-direction:column;gap:10px;">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <strong style="font-size:14.5px;">Character Banner</strong>
          <span id="ios-wp-cbadge" class="ios-badge num"></span>
        </div>
        <div style="display:flex;gap:10px;align-items:flex-end;">
          <label class="ios-field" style="width:92px;"><span class="ios-field-label">Pity</span><input id="iwp-cp" type="number" min="0" max="89" class="ios-input num" value="${draft.charPity}" ${ro ? 'disabled' : ''} /></label>
          <div class="ios-segmented" style="flex:1;">
            <button type="button" class="ios-seg-btn num ${!draft.charGuaranteed ? 'active' : ''}" data-iwp-cg="0" ${ro ? 'disabled' : ''}>50/50</button>
            <button type="button" class="ios-seg-btn num ${draft.charGuaranteed ? 'active' : ''}" data-iwp-cg="1" ${ro ? 'disabled' : ''}>Guaranteed</button>
          </div>
        </div>
        <div id="ios-wp-cread" class="num text-muted" style="font-size:13px;display:flex;flex-direction:column;gap:4px;"></div>
      </div>

      <div class="ios-card" style="display:flex;flex-direction:column;gap:10px;">
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <strong style="font-size:14.5px;">Weapon Banner</strong>
          <span id="ios-wp-wbadge" class="ios-badge num"></span>
        </div>
        <div style="display:flex;gap:10px;align-items:flex-end;">
          <label class="ios-field" style="width:92px;"><span class="ios-field-label">Pity</span><input id="iwp-wp" type="number" min="0" max="79" class="ios-input num" value="${draft.weaponPity}" ${ro ? 'disabled' : ''} /></label>
          <div class="ios-segmented" style="flex:1;">
            <button type="button" class="ios-seg-btn num ${draft.weaponFatePoints === 0 ? 'active' : ''}" data-iwp-fp="0" ${ro ? 'disabled' : ''}>0 Fate Pts</button>
            <button type="button" class="ios-seg-btn num ${draft.weaponFatePoints >= 1 ? 'active' : ''}" data-iwp-fp="1" ${ro ? 'disabled' : ''}>1 Fate Pt</button>
          </div>
        </div>
        <div id="ios-wp-wread" class="num text-muted" style="font-size:13px;display:flex;flex-direction:column;gap:4px;"></div>
      </div>

      <div id="ios-wp-verdict" class="ios-card" style="font-size:13.5px;line-height:1.45;border-color:var(--ios-gold-line);"></div>
      ${!ro ? '<button type="button" id="iwp-save" class="ios-btn ios-btn-primary">Save Wish Plan</button>' : ''}
    `,
    onMount: (body) => {
      const recalc = () => {
        const p = calcWishGoalProjection({
          ...baseWallet,
          primogems: draft.primogems,
          intertwinedFates: draft.intertwinedFates,
          wishGoal: {
            ...(baseWallet.wishGoal || {}),
            hasWelkin: draft.welkinDaysLeft > 0,
            welkinDaysLeft: draft.welkinDaysLeft,
            hasBattlePass: draft.hasBattlePass,
            bpLevel: draft.bpLevel,
            charPity: draft.charPity,
            charGuaranteed: draft.charGuaranteed,
            weaponPity: draft.weaponPity,
            weaponFatePoints: draft.weaponFatePoints
          }
        });
        const liq = p.projectedLiquidPulls;
        body.querySelector('#ios-wp-liquid').textContent = `${liq} liquid`;
        body.querySelector('#ios-wp-income').textContent = `Stash ${p.currentPulls} + Comm ${p.commPrimos}p + Welkin ${p.activeWelkinDays}d (${p.welkinPrimos}p) + BP Lv.${p.bpLevel} (${p.hasBattlePass && p.bpLevel < 50 ? `+${p.remainingBpFates}F/${p.remainingBpPrimos}p` : '+0'})`;
        const ct = p.charTrack;
        const wt = p.weaponTrack;
        body.querySelector('#ios-wp-cbadge').textContent = ct.canGuaranteeC0 ? 'C0 Covered ✓' : `${ct.toGuaranteedC0Hard - liq} short`;
        body.querySelector('#ios-wp-cread').innerHTML = `<div>Next 5★: <strong>${ct.toNextSoft} soft / ${ct.toNextHard} hard</strong></div><div>Guaranteed C0: <strong class="text-gold">${ct.toGuaranteedC0Soft} soft / ${ct.toGuaranteedC0Hard} hard</strong></div>`;
        body.querySelector('#ios-wp-wbadge').textContent = wt.canGuaranteeR1Solo ? 'R1 Covered ✓' : `${wt.toGuaranteedR1Hard - liq} short`;
        body.querySelector('#ios-wp-wread').innerHTML = `<div>Next 5★: <strong>${wt.toNextSoft} soft / ${wt.toNextHard} hard</strong></div><div>Guaranteed R1: <strong class="text-gold">${wt.toGuaranteedR1Soft} soft / ${wt.toGuaranteedR1Hard} hard</strong></div>`;
        const rem = Math.max(0, ct.leftoverAfterC0Hard);
        body.querySelector('#ios-wp-verdict').innerHTML = wt.canGuaranteeBothHard
          ? `<strong class="text-mint">C0 + R1 Guaranteed:</strong> ${liq} liquid covers both worst-case (${ct.toGuaranteedC0Hard + wt.toGuaranteedR1Hard}).`
          : ct.canGuaranteeC0
            ? `<strong class="text-gold">C0 Guaranteed:</strong> ${rem} liquid pulls left for Weapon Banner (need ${wt.toGuaranteedR1Soft} soft / ${wt.toGuaranteedR1Hard} hard).`
            : `<strong class="text-coral">Focus C0 First:</strong> ${liq} liquid vs. ${ct.toGuaranteedC0Soft} soft / ${ct.toGuaranteedC0Hard} hard needed for C0.`;
      };

      const bindN = (sel, key, min, max) => {
        body.querySelector(sel)?.addEventListener('input', (e) => {
          draft[key] = Math.min(max, Math.max(min, Math.floor(Number(e.target.value) || 0)));
          recalc();
        });
      };
      bindN('#iwp-primos', 'primogems', 0, 9999999);
      bindN('#iwp-fates', 'intertwinedFates', 0, 99999);
      bindN('#iwp-welkin', 'welkinDaysLeft', 0, 180);
      bindN('#iwp-bplvl', 'bpLevel', 1, 50);
      bindN('#iwp-cp', 'charPity', 0, 89);
      bindN('#iwp-wp', 'weaponPity', 0, 79);
      body.querySelector('#iwp-bp')?.addEventListener('change', (e) => { draft.hasBattlePass = Boolean(e.target.checked); recalc(); });
      body.querySelectorAll('[data-iwp-cg]').forEach((b) => b.addEventListener('click', () => {
        draft.charGuaranteed = b.dataset.iwpCg === '1';
        body.querySelectorAll('[data-iwp-cg]').forEach((x) => x.classList.toggle('active', x === b));
        recalc();
      }));
      body.querySelectorAll('[data-iwp-fp]').forEach((b) => b.addEventListener('click', () => {
        draft.weaponFatePoints = Number(b.dataset.iwpFp) || 0;
        body.querySelectorAll('[data-iwp-fp]').forEach((x) => x.classList.toggle('active', x === b));
        recalc();
      }));
      body.querySelector('#iwp-save')?.addEventListener('click', async (e) => {
        const btn = e.currentTarget;
        btn.disabled = true;
        btn.textContent = 'Saving...';
        account.wallet = {
          ...(account.wallet || {}),
          primogems: draft.primogems,
          intertwinedFates: draft.intertwinedFates,
          wishGoal: {
            ...(account.wallet?.wishGoal || {}),
            hasWelkin: draft.welkinDaysLeft > 0,
            welkinDaysLeft: draft.welkinDaysLeft,
            hasBattlePass: draft.hasBattlePass,
            bpLevel: draft.bpLevel,
            charPity: draft.charPity,
            charGuaranteed: draft.charGuaranteed,
            weaponPity: draft.weaponPity,
            weaponFatePoints: draft.weaponFatePoints
          }
        };
        try {
          if (!state.isPreviewDemo) await saveAccountSection(state.sessionUser, 'wallet', account.wallet);
          closeSheet();
          renderApp();
          showToast('Wish & pity plan saved');
        } catch (err) {
          if (isSessionExpiredError(err)) { closeSheet(); return handleSessionExpired(); }
          showToast(`Save failed: ${err.message}`, { isError: true });
          btn.disabled = false;
          btn.textContent = 'Save Wish Plan';
        }
      });
      recalc();
    }
  });
}

function openGoodImportSheet() {
  let pending = null;
  openSheet({
    title: 'Import GOOD v3 JSON',
    html: `
      <p class="text-muted" style="margin:0;font-size:13.5px;">Select or paste an Irminsul / Inventory Kamera GOOD v3 JSON scan to sync your roster, weapons, artifacts, and bag.</p>
      <input type="file" id="ios-good-file" accept=".json,application/json" class="ios-input" style="padding:10px;" />
      <textarea id="ios-good-paste" class="ios-textarea" rows="4" placeholder="Or paste GOOD v3 JSON here..."></textarea>
      <div id="ios-good-preview" class="ios-card" hidden></div>
      <button type="button" id="ios-good-commit" class="ios-btn ios-btn-primary" disabled>Sync Archive</button>
    `,
    onMount: (body) => {
      const prevEl = body.querySelector('#ios-good-preview');
      const commitBtn = body.querySelector('#ios-good-commit');
      const parseRaw = (txt) => {
        try {
          const parsed = JSON.parse(txt);
          validateGoodV3(parsed);
          const diff = computeGoodImportDiff(state.ownAccount, parsed);
          pending = { raw: parsed, diff };
          prevEl.hidden = false;
          prevEl.innerHTML = `
            <div style="display:flex;flex-direction:column;gap:6px;font-size:13.5px;">
              <div><strong>Characters:</strong> <span class="num text-gold">${diff.charChanges.length} changes</span> / ${diff.charactersTotal}</div>
              <div><strong>Weapons:</strong> <span class="num text-mint">${diff.weaponChanges.length} changes</span> / ${diff.weaponsTotal}</div>
              <div><strong>Artifacts:</strong> <span class="num text-cyan">${diff.equippedArtifactsCount || 0} equipped</span> / ${diff.artifactsTotal || 0}</div>
              <div><strong>Materials:</strong> <span class="num text-mint">${diff.matChanges.length} synced</span></div>
            </div>
          `;
          commitBtn.disabled = false;
        } catch (err) {
          pending = null;
          prevEl.hidden = false;
          prevEl.innerHTML = `<div class="text-coral" style="font-size:13.5px;">${esc(err.message)}</div>`;
          commitBtn.disabled = true;
        }
      };
      body.querySelector('#ios-good-file')?.addEventListener('change', async (e) => {
        const f = e.target.files?.[0];
        if (f) parseRaw(await f.text());
      });
      body.querySelector('#ios-good-paste')?.addEventListener('input', (e) => {
        if (e.target.value.trim()) parseRaw(e.target.value.trim());
      });
      commitBtn?.addEventListener('click', async () => {
        if (!pending || isReadOnly()) return;
        commitBtn.disabled = true;
        commitBtn.textContent = 'Syncing...';
        try {
          const merged = pending.diff.mergedAccount;
          if (!merged.wallet) merged.wallet = {};
          merged.wallet.lastGoodImportAt = new Date().toISOString();
          if (!state.isPreviewDemo) {
            await commitGoodImport(state.sessionUser, pending.raw, merged);
            await saveAccountSection(state.sessionUser, 'wallet', merged.wallet);
          }
          state.ownAccount = merged;
          closeSheet();
          renderApp();
          showToast('GOOD v3 archive synced!');
        } catch (err) {
          if (isSessionExpiredError(err)) return handleSessionExpired();
          showToast(`Import failed: ${err.message}`, { isError: true });
          commitBtn.disabled = false;
          commitBtn.textContent = 'Sync Archive';
        }
      });
    }
  });
}

function openProfileSheet() {
  const st = getCatalogStatus();
  const appVer = window.GENSHIN_SHEET_CONFIG?.APP_VERSION || 'v3.3.0';
  const currentViewMode = (() => { try { return localStorage.getItem('aaru_view_mode') || 'auto'; } catch { return 'auto'; } })();
  const users = (state.visibleUsers?.length ? state.visibleUsers : [state.sessionUser]).map((u) =>
    typeof u === 'string' ? { user: u, displayName: u } : u
  );
  const activeKey = state.viewingPartner ? state.partnerUser : state.sessionUser;

  openSheet({
    title: 'Account & System',
    html: `
      <div class="ios-card" style="display:flex;flex-direction:column;gap:12px;">
        <label class="ios-field">
          <span class="ios-field-label">Account View</span>
          <select id="ios-acct-sel" class="ios-select">
            ${users.map((u) => `<option value="${esc(u.user)}" ${activeKey === u.user ? 'selected' : ''}>${esc(u.displayName || u.user)}${u.user === state.sessionUser ? ' (You)' : ' (Partner · Read-Only)'}</option>`).join('')}
          </select>
        </label>
        <label class="ios-field">
          <span class="ios-field-label">Server Reset Region</span>
          <select id="ios-srv-sel" class="ios-select">
            ${['NA', 'EU', 'Asia', 'TW'].map((s) => `<option value="${s}" ${state.serverId === s ? 'selected' : ''}>${s}</option>`).join('')}
          </select>
        </label>
        <label class="ios-field">
          <span class="ios-field-label">Interface Mode</span>
          <select id="ios-mode-sel" class="ios-select">
            <option value="auto" ${currentViewMode === 'auto' ? 'selected' : ''}>Auto (Phone / Touch)</option>
            <option value="mobile" ${currentViewMode === 'mobile' ? 'selected' : ''}>iOS Mobile App</option>
            <option value="desktop" ${currentViewMode === 'desktop' ? 'selected' : ''}>Desktop Observatory</option>
          </select>
        </label>
      </div>

      ${isAdminUser() ? `<button type="button" id="ios-create-invite" class="ios-btn ios-btn-secondary">+ Generate Invite Link (48h)</button>` : ''}
      ${!isReadOnly() ? `<button type="button" id="ios-open-good" class="ios-btn ios-btn-primary">+ Import GOOD v3 JSON</button>` : ''}
      <button type="button" id="ios-refresh-cat" class="ios-btn ios-btn-secondary">Refresh Live Catalog (${esc(st.lunarisVer || 'snapshot')})</button>

      <div class="ios-group">
        <div class="ios-row ios-row-static" style="justify-content:space-between;"><span class="text-muted">Version</span><strong class="num">${esc(appVer)}</strong></div>
        <div class="ios-row ios-row-static" style="justify-content:space-between;"><span class="text-muted">Catalog</span><strong class="num">${esc(st.source || 'snapshot')}</strong></div>
      </div>

      <button type="button" id="ios-logout-btn" class="ios-btn ios-btn-danger">Sign Out</button>
    `,
    onMount: (body) => {
      body.querySelector('#ios-acct-sel')?.addEventListener('change', async (e) => {
        const target = e.target.value;
        closeSheet();
        if (target === state.sessionUser) {
          state.viewingPartner = false;
          state.partnerAccount = null;
          state.partnerUser = null;
          setReadOnlyViewState(false);
          state.pushedView = null;
          renderApp();
          return;
        }
        if (state.isPreviewDemo) {
          state.partnerUser = target;
          state.partnerAccount = cloneMockAccount(target);
          state.viewingPartner = true;
          setReadOnlyViewState(true);
          state.pushedView = null;
          renderApp();
          return;
        }
        const meta = users.find((u) => u.user === target);
        showLoading(`Loading ${meta?.displayName || target}'s archive (Read-Only)...`);
        try {
          const res = await fetchPartnerAccount(target);
          state.partnerUser = target;
          state.partnerAccount = res?.account || res;
          state.viewingPartner = true;
          setReadOnlyViewState(true);
          state.pushedView = null;
          renderApp();
          showToast(`Viewing ${state.partnerAccount?.displayName || target} (Read-Only)`);
        } catch (err) {
          if (isSessionExpiredError(err)) return handleSessionExpired('Your session expired (6h limit). Please sign in again.');
          showToast(`Account switch failed: ${err.message}`, { isError: true });
        } finally {
          hideLoading();
        }
      });

      body.querySelector('#ios-srv-sel')?.addEventListener('change', (e) => {
        state.serverId = e.target.value;
        try { if (state.sessionUser) localStorage.setItem(`aaru_server_${state.sessionUser}`, state.serverId); } catch { /* ignore */ }
        closeSheet();
        renderApp();
      });

      body.querySelector('#ios-mode-sel')?.addEventListener('change', (e) => {
        try { localStorage.setItem('aaru_view_mode', e.target.value); } catch { /* ignore */ }
        const url = new URL(window.location.href);
        url.searchParams.delete('view');
        window.location.href = url.toString();
      });

      body.querySelector('#ios-create-invite')?.addEventListener('click', async (e) => {
        if (!isAdminUser()) return;
        const b = e.currentTarget;
        const orig = b.textContent;
        b.disabled = true;
        b.textContent = 'Generating...';
        try {
          const res = await createInviteLink();
          if (!res?.token) throw new Error('Server did not return an invite token.');
          const inviteUrl = `${window.location.origin}/?invite=${encodeURIComponent(res.token)}`;
          try {
            await navigator.clipboard.writeText(inviteUrl);
            showToast('One-time invite link copied (valid 48h)');
          } catch {
            window.prompt('Copy your one-time invite link (valid 48h):', inviteUrl);
          }
        } catch (err) {
          if (isSessionExpiredError(err)) return handleSessionExpired();
          showToast(err?.message || 'Failed to create invite link', { isError: true });
        } finally {
          b.disabled = false;
          b.textContent = orig;
        }
      });

      body.querySelector('#ios-open-good')?.addEventListener('click', openGoodImportSheet);

      body.querySelector('#ios-refresh-cat')?.addEventListener('click', async (e) => {
        const b = e.currentTarget;
        b.disabled = true;
        b.textContent = 'Refreshing...';
        try {
          await refreshLiveCatalog();
          closeSheet();
          renderApp();
          showToast('Catalog refreshed');
        } catch (err) {
          showToast(`Refresh failed: ${err.message}`, { isError: true });
          b.disabled = false;
        }
      });

      body.querySelector('#ios-logout-btn')?.addEventListener('click', () => {
        handleSessionExpired('Signed out.');
      });
    }
  });
}

/* ---------- Screen 1: Today ---------- */
function getTargetLabel(t) {
  if (!t) return 'Aaru Archive';
  if (t.label) return t.label;
  if (t.kind === 'weapon' || (!t.characterKey && t.weaponKey)) {
    return getWeaponMeta(t.weaponKey).name || splitPascal(t.weaponKey);
  }
  return getCharacterMeta(t.characterKey).name || splitPascal(t.characterKey);
}

function getTargetTalentTuple(t) {
  if (t?.targetTalent && typeof t.targetTalent === 'object') {
    return [
      Number(t.targetTalent.auto) || 1,
      Number(t.targetTalent.skill) || 1,
      Number(t.targetTalent.burst) || 1
    ];
  }
  if (Array.isArray(t?.targetTalents)) {
    return [
      Number(t.targetTalents[0]) || 1,
      Number(t.targetTalents[1]) || 1,
      Number(t.targetTalents[2]) || 1
    ];
  }
  return [9, 9, 9];
}

function renderTodayScreen(account) {
  const patchCal = getPatchCalendarInfo(state.serverId);
  const queue = sortAndLabelPrefarmQueue(account.prefarmQueue || []);
  const waterfall = calculateWaterfallPrefarm(queue, account.inventory || {}, account.wallet || null);
  const sharedPool = calculatePrioritySharedPool(queue, account.inventory || {}, account.wallet || null, patchCal.effectiveScheduleDay || patchCal.inGameDay);
  const twoPass = calculateTwoPassMilestonePlan(queue, account.inventory || {}, account.wallet || null, state.serverId);
  const mora = calcMoraStrategy(account, sharedPool, twoPass, patchCal);
  const spares = calcSpareReserves(account, sharedPool);
  const wishProj = calcWishGoalProjection(account.wallet || {});

  const targets = queue.map((t) => {
    const rows = waterfall instanceof Map ? (waterfall.get(t.id) || []) : [];
    return {
      ...t,
      label: getTargetLabel(t),
      rows,
      tel: calcTargetTelemetry(t, sharedPool, state.serverId),
      pct: calcTargetReadinessPct(rows)
    };
  });
  const lead = targets.find((t) => t.id === state.todayFocusedId) || targets[0] || null;
  const leadIsWep = lead ? (lead.kind === 'weapon' || (!lead.characterKey && Boolean(lead.weaponKey))) : false;
  const leadMeta = lead && !leadIsWep ? getCharacterMeta(lead.characterKey) : null;
  const leadEl = leadMeta ? String(leadMeta.element || '').toLowerCase() : '';

  const scheduleDay = patchCal.effectiveScheduleDay || patchCal.inGameDay;
  const domainsToday = getDomainScheduleForDay(scheduleDay);
  const openDomains = (Array.isArray(domainsToday) ? domainsToday : []).map((dom) => {
    const rewardNorms = new Set((dom.rewards || []).map((r) => normalizeAssetKey(r.key)));
    const rewardNames = new Set((dom.rewards || []).map((r) => r.name));
    let isQueued = false;
    if (dom.domainType === 'Talent') {
      isQueued = queue.some((t) => {
        if (!t.characterKey) return false;
        const meta = getCharacterMeta(t.characterKey);
        return rewardNorms.has(meta.domainMatKey) || rewardNames.has(meta.talentBook);
      });
    } else if (dom.domainType === 'Weapon') {
      isQueued = queue.some((t) => {
        if (!t.weaponKey) return false;
        const wm = getWeaponMeta(t.weaponKey);
        return rewardNorms.has(wm.domainMatKey);
      });
    }
    return {
      ...dom,
      rewardLabels: (dom.rewards || []).map((r) => r.name || splitPascal(r.key)).filter(Boolean),
      isQueued
    };
  });
  const queuedDomains = openDomains.filter((d) => d.isQueued);
  const otherDomains = openDomains.filter((d) => !d.isQueued);

  return `
    <div class="ios-large-head">
      <h1 class="ios-large-title">Today</h1>
      <span class="ios-badge num">${esc(patchCal.inGameDay)} · ${esc(state.serverId)}</span>
    </div>

    <section class="ios-hero-ticket" ${leadEl ? `data-el="${esc(leadEl)}"` : ''}>
      <div class="ios-hero-art">
        ${lead && !leadIsWep ? `<div class="ios-hero-art-bg">${renderGachaSplash(lead.characterKey, '')}</div>` : ''}
        <div class="ios-hero-content" style="display:flex;justify-content:space-between;align-items:center;">
          <span class="ios-badge num" style="background:rgba(6,8,18,0.72);color:var(--ios-gold);border-color:var(--ios-gold-line);">PATCH ${esc(patchCal.nextVersion || patchCal.version || '7.3')}</span>
          <span class="ios-badge num" style="background:rgba(6,8,18,0.72);">${patchCal.isAllDomainsOpenSurge ? 'ALL DOMAINS OPEN' : esc(patchCal.inGameDay)}</span>
        </div>
        <div class="ios-hero-content">
          <h2 class="ios-hero-title">${esc(lead ? lead.label : 'AARU ARCHIVE').toUpperCase()}</h2>
          <div style="font-size:13px;color:var(--ios-text-2);margin-top:4px;">${esc(mora?.badgeText || 'Ready for daily dispatch')}</div>
        </div>
      </div>
      <div class="ios-hero-stub">
        <div>
          <div class="ios-reserve-lbl">Countdown</div>
          <div class="num text-gold" style="font-size:21px;font-weight:700;">${esc(patchCal.countdownToNextText || `${Math.ceil(patchCal.daysToNextPhase || 0)}d`)}</div>
        </div>
        <div style="text-align:right;">
          <div class="ios-reserve-lbl">Natural Resin</div>
          <div class="num text-cyan" style="font-size:21px;font-weight:700;">~${(patchCal.naturalResinToNext || 0).toLocaleString()}</div>
        </div>
      </div>
    </section>

    <section class="ios-reserves-grid" aria-label="Account Reserves">
      <div class="ios-reserve-cell">
        <span class="ios-reserve-lbl">Spare Mora</span>
        <strong class="ios-reserve-val num ${spares.spareMora < 0 ? 'text-coral' : 'text-gold'}">${formatCompact(spares.spareMora)}</strong>
      </div>
      <div class="ios-reserve-cell">
        <span class="ios-reserve-lbl">Hero's Wit</span>
        <strong class="ios-reserve-val num ${spares.spareWits < 0 ? 'text-coral' : ''}">${Math.round(spares.spareWits || 0).toLocaleString()}</strong>
      </div>
      <button type="button" id="ios-open-wish-planner" class="ios-reserve-cell" style="border:none;background:transparent;color:inherit;cursor:pointer;">
        <span class="ios-reserve-lbl">Wishes ›</span>
        <strong class="ios-reserve-val num text-cyan">${Math.round(wishProj?.currentPulls || 0).toLocaleString()}</strong>
      </button>
    </section>

    ${
      targets.length
        ? `<div class="ios-section-head">
             <h2 class="ios-section-title">Active Prefarm Queue</h2>
             <button type="button" class="ios-back-btn" data-jump-tab="prefarm" style="font-size:13.5px;min-height:32px;">Manage ›</button>
           </div>
           <div class="ios-group">
             ${targets
               .map((t) => {
                 const isWep = t.kind === 'weapon' || (!t.characterKey && Boolean(t.weaponKey));
                 const remResin = Number(t.tel?.totalUnfundedResin || 0);
                 return `
                   <button type="button" class="ios-row" data-jump-tab="prefarm">
                     ${isWep ? renderAssetIcon('weapons', t.weaponKey, t.label, 'icon-sm') : renderAssetIcon('characters', t.characterKey, t.label, 'icon-sm')}
                     <div style="min-width:0;flex:1;">
                       <div style="font-weight:600;font-size:15px;">${esc(t.label)}</div>
                       <div class="num text-muted" style="font-size:12.5px;">${remResin > 0 ? `${remResin.toLocaleString()} Resin left · ${esc(t.tel?.etaLabel || '')}` : 'All farmable mats ready'}</div>
                     </div>
                     <strong class="num ${t.pct >= 100 ? 'text-mint' : 'text-gold'}" style="font-size:17px;">${t.pct}%</strong>
                   </button>`;
               })
               .join('')}
           </div>`
        : ''
    }

    <div class="ios-section-head">
      <h2 class="ios-section-title">Open Domains · ${esc(patchCal.inGameDay)}</h2>
    </div>
    <div class="ios-group">
      ${(queuedDomains.length ? queuedDomains : openDomains.slice(0, 3))
        .map(
          (d) => `
          <div class="ios-row ios-row-static">
            <div style="min-width:0;flex:1;">
              <div style="font-weight:600;font-size:14.5px;">${esc(d.name || d.domain || '')}</div>
              <div class="text-muted" style="font-size:12.5px;">${esc((d.rewardLabels || []).join(' · '))}</div>
            </div>
            ${d.isQueued ? '<span class="ios-badge num text-mint">QUEUED</span>' : `<span class="ios-badge">${esc(d.region || d.domainType || '')}</span>`}
          </div>`
        )
        .join('')}
      ${
        otherDomains.length
          ? `<button type="button" class="ios-row" id="ios-toggle-domains" style="justify-content:center;color:var(--ios-gold);font-weight:600;font-size:13.5px;">
               ${state.todayDomainsExpanded ? 'Hide other open domains ▴' : `Show all ${otherDomains.length} other open domains ▾`}
             </button>
             ${
               state.todayDomainsExpanded
                 ? otherDomains
                     .map(
                       (d) => `
                       <div class="ios-row ios-row-static" style="opacity:0.82;">
                         <div style="min-width:0;flex:1;">
                           <div style="font-weight:600;font-size:14px;">${esc(d.name || d.domain || '')}</div>
                           <div class="text-muted" style="font-size:12px;">${esc((d.rewardLabels || []).join(' · '))}</div>
                         </div>
                         <span class="ios-badge">${esc(d.region || d.domainType || '')}</span>
                       </div>`
                     )
                     .join('')
                 : ''
             }`
          : ''
      }
    </div>
  `;
}

/* ---------- Screen 2: Prefarm ---------- */
function openAddTargetSheet(account) {
  const allChars = getAllCharacterKeys().sort((a, b) => getCharacterMeta(a).name.localeCompare(getCharacterMeta(b).name));
  const allWeps = getAllWeaponKeys().map((k) => ({ key: k, name: getWeaponMeta(k).name, rarity: getWeaponMeta(k).rarity || 4 })).sort((a, b) => a.name.localeCompare(b.name));

  openSheet({
    title: 'Add Prefarm Target',
    html: `
      <div class="ios-segmented" role="group" aria-label="Target type">
        <button type="button" class="ios-seg-btn active" id="ios-add-tab-char">Character</button>
        <button type="button" class="ios-seg-btn" id="ios-add-tab-wep">Standalone Weapon</button>
      </div>
      <div id="ios-add-char-pane" style="display:flex;flex-direction:column;gap:12px;">
        <label class="ios-field">
          <span class="ios-field-label">Character</span>
          <select id="ios-add-char-sel" class="ios-select">${allChars.map((k) => `<option value="${esc(k)}">${esc(getCharacterMeta(k).name)}</option>`).join('')}</select>
        </label>
        <label class="ios-field">
          <span class="ios-field-label">Optional Paired Weapon (1→90)</span>
          <select id="ios-add-pair-sel" class="ios-select">
            <option value="">None</option>
            ${allWeps.map((w) => `<option value="${esc(w.key)}">${esc(w.name)} (${w.rarity}★)</option>`).join('')}
          </select>
        </label>
        <button type="button" id="ios-add-char-go" class="ios-btn ios-btn-primary">Add Character to Queue</button>
      </div>
      <div id="ios-add-wep-pane" style="display:flex;flex-direction:column;gap:12px;" hidden>
        <label class="ios-field">
          <span class="ios-field-label">Weapon (Lv.1 → 90)</span>
          <select id="ios-add-wep-sel" class="ios-select">${allWeps.map((w) => `<option value="${esc(w.key)}">${esc(w.name)} (${w.rarity}★)</option>`).join('')}</select>
        </label>
        <button type="button" id="ios-add-wep-go" class="ios-btn ios-btn-primary">Add Weapon to Queue</button>
      </div>
    `,
    onMount: (body) => {
      const cTab = body.querySelector('#ios-add-tab-char');
      const wTab = body.querySelector('#ios-add-tab-wep');
      const cPane = body.querySelector('#ios-add-char-pane');
      const wPane = body.querySelector('#ios-add-wep-pane');
      cTab.addEventListener('click', () => { cTab.classList.add('active'); wTab.classList.remove('active'); cPane.hidden = false; wPane.hidden = true; });
      wTab.addEventListener('click', () => { wTab.classList.add('active'); cTab.classList.remove('active'); wPane.hidden = false; cPane.hidden = true; });
      body.querySelector('#ios-add-char-go')?.addEventListener('click', () => {
        const ck = body.querySelector('#ios-add-char-sel').value;
        const wk = body.querySelector('#ios-add-pair-sel').value;
        const next = [
          ...(account.prefarmQueue || []),
          { id: `pf-${Date.now()}`, kind: 'character', characterKey: ck, currentLevel: 1, targetLevel: 90, currentTalent: { auto: 1, skill: 1, burst: 1 }, targetTalent: { auto: 9, skill: 9, burst: 9 }, ...(wk ? { weaponKey: wk, weaponCurrentLevel: 1, weaponTargetLevel: 90 } : {}) }
        ];
        closeSheet();
        commitPrefarmQueue(next);
        showToast(`Added ${getCharacterMeta(ck).name}`);
      });
      body.querySelector('#ios-add-wep-go')?.addEventListener('click', () => {
        const wk = body.querySelector('#ios-add-wep-sel').value;
        const next = [...(account.prefarmQueue || []), { id: `pfw-${Date.now()}`, kind: 'weapon', weaponKey: wk, weaponCurrentLevel: 1, weaponTargetLevel: 90 }];
        closeSheet();
        commitPrefarmQueue(next);
        showToast(`Added ${getWeaponMeta(wk).name}`);
      });
    }
  });
}

function renderPrefarmScreen(account) {
  const patchCal = getPatchCalendarInfo(state.serverId);
  const queue = sortAndLabelPrefarmQueue(account.prefarmQueue || []);
  const waterfall = calculateWaterfallPrefarm(queue, account.inventory || {}, account.wallet || null);
  const sharedPool = calculatePrioritySharedPool(queue, account.inventory || {}, account.wallet || null, patchCal.inGameDay);
  const resin = calcResinAllocationSummary(sharedPool);
  const delta = (patchCal.naturalResinToNext || 0) - resin.totalResin;
  const pct = Math.min(100, (resin.totalResin / Math.max(patchCal.naturalResinToNext || 180, resin.totalResin || 180)) * 100);
  const solvent = Number(account.inventory?.DreamSolvent?.count ?? 0);
  const oreItem = sharedPool.find((i) => i.key === 'MysticEnhancementOre');
  const allWeps = getAllWeaponKeys().map((k) => ({ key: k, name: getWeaponMeta(k).name, rarity: getWeaponMeta(k).rarity || 4 })).sort((a, b) => a.name.localeCompare(b.name));

  return `
    <div class="ios-large-head">
      <h1 class="ios-large-title">Prefarm</h1>
      <span class="ios-badge num ${delta >= 0 ? 'text-mint' : 'text-coral'}">${delta >= 0 ? `+${delta.toLocaleString()} SURPLUS` : `${delta.toLocaleString()} SHORT`}</span>
    </div>

    <section class="ios-card">
      <div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:8px;">
        <span class="text-muted" style="font-weight:600;">Resin Dispatch</span>
        <strong class="num">${resin.totalResin.toLocaleString()} / ~${(patchCal.naturalResinToNext || 0).toLocaleString()}</strong>
      </div>
      <div class="ios-progress-track">
        <div class="ios-progress-fill ${delta < 0 ? 'is-short' : ''}" style="width:${pct.toFixed(1)}%;"></div>
      </div>
      <div class="ios-stat-grid" style="margin-top:12px;">
        ${resin.buckets.map((b) => `<div style="display:flex;justify-content:space-between;font-size:13px;"><span class="text-muted">${esc(b.label)}</span><strong class="num">${b.resin.toLocaleString()}</strong></div>`).join('')}
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px;">
        <span class="ios-badge num ${solvent < 5 ? 'text-amber' : 'text-mint'}">Dream Solvent: ${solvent}</span>
        ${oreItem ? `<span class="ios-badge num ${oreItem.deficit > 0 ? 'text-coral' : 'text-mint'}">Mystic Ore: ${(oreItem.owned || 0).toLocaleString()} / ${(oreItem.neededTotal || 0).toLocaleString()}</span>` : ''}
      </div>
    </section>

    ${
      queue.length
        ? queue
            .map((t, idx) => {
              const isWep = t.kind === 'weapon' || (!t.characterKey && Boolean(t.weaponKey));
              const label = getTargetLabel(t);
              const rows = waterfall instanceof Map ? (waterfall.get(t.id) || []) : [];
              const readyPct = calcTargetReadinessPct(rows);
              const missing = rows.filter((r) => (r.delta ?? -(r.deficit || 0)) < 0).slice(0, 6);
              const talents = getTargetTalentTuple(t);
              return `
                <article class="ios-card">
                  <div style="display:flex;align-items:center;gap:12px;">
                    ${isWep ? renderAssetIcon('weapons', t.weaponKey, label, 'icon-sm') : renderAssetIcon('characters', t.characterKey, label, 'icon-sm')}
                    <div style="min-width:0;flex:1;">
                      <div style="font-weight:700;font-size:16px;">${esc(label)}</div>
                      <div class="num text-muted" style="font-size:12.5px;">${esc(t.tierLabel || `#${idx + 1}`)} · ${readyPct}% READY</div>
                    </div>
                    ${
                      !isReadOnly()
                        ? `<div style="display:flex;align-items:center;gap:6px;">
                             <button type="button" class="ios-icon-btn" style="width:40px;height:40px;" data-pf-move="up" data-pf-id="${esc(t.id)}" aria-label="Move up" ${idx === 0 ? 'disabled' : ''}>↑</button>
                             <button type="button" class="ios-icon-btn" style="width:40px;height:40px;" data-pf-move="down" data-pf-id="${esc(t.id)}" aria-label="Move down" ${idx === queue.length - 1 ? 'disabled' : ''}>↓</button>
                             <button type="button" class="ios-icon-btn text-coral" style="width:40px;height:40px;margin-left:8px;" data-pf-del="${esc(t.id)}" aria-label="Remove">✕</button>
                           </div>`
                        : ''
                    }
                  </div>

                  ${
                    !isWep && !isReadOnly()
                      ? `<div class="ios-stepper-grid">
                           ${[
                             ['LV', 'lv', t.targetLevel || 90],
                             ['A', 'a', talents[0]],
                             ['E', 'e', talents[1]],
                             ['Q', 'q', talents[2]]
                           ]
                             .map(
                               ([lbl, fld, val]) => `
                               <div class="ios-stepper">
                                 <button type="button" class="ios-step-btn" data-pf-step="-1" data-pf-id="${esc(t.id)}" data-pf-f="${fld}" aria-label="Decrease ${lbl}">−</button>
                                 <span class="num" style="font-size:14px;font-weight:700;">${lbl} ${val}</span>
                                 <button type="button" class="ios-step-btn" data-pf-step="1" data-pf-id="${esc(t.id)}" data-pf-f="${fld}" aria-label="Increase ${lbl}">+</button>
                               </div>`
                             )
                             .join('')}
                         </div>
                         <select class="ios-select" style="margin-top:10px;min-height:40px;" data-pf-pair="${esc(t.id)}" aria-label="Paired weapon">
                           <option value="">+ Pair Weapon (Lv.1 → 90)</option>
                           ${allWeps.map((w) => `<option value="${esc(w.key)}" ${t.weaponKey === w.key ? 'selected' : ''}>${esc(w.name)} (${w.rarity}★)</option>`).join('')}
                         </select>`
                      : ''
                  }

                  ${
                    missing.length
                      ? `<div class="ios-mat-chips">
                           ${missing
                             .map(
                               (m) => `
                               <button type="button" class="ios-mat-chip" data-open-mat="${esc(m.key)}" data-mat-need="${m.needed || 0}">
                                 ${renderAssetIcon('materials', m.key, m.name, 'icon-xs')}
                                 <div style="min-width:0;flex:1;">
                                   <div style="font-size:12px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(m.name)}</div>
                                   <div class="num text-coral" style="font-size:12px;">${(m.delta ?? -(m.deficit || 0)).toLocaleString()}</div>
                                 </div>
                               </button>`
                             )
                             .join('')}
                         </div>`
                      : `<div class="num text-mint" style="margin-top:10px;font-size:13px;font-weight:600;">All farmable materials ready ✓</div>`
                  }
                </article>`;
            })
            .join('')
        : `<div class="ios-card text-muted" style="text-align:center;padding:28px 16px;">No prefarm targets queued. Tap <strong>+</strong> above to add a character or weapon.</div>`
    }
  `;
}

/* ---------- Screen 3: Characters + Full-Bleed Dossier ---------- */
function getFilteredRoster(account) {
  const ownedMap = new Map((account.characters || []).map((c) => [c.key, c]));
  const allKeys = [...new Set([...ownedMap.keys(), ...getAllCharacterKeys()])];
  const q = state.rosterSearch.trim().toLowerCase();
  const list = allKeys
    .map((key) => {
      const ow = ownedMap.get(key) || null;
      return { key, owned: Boolean(ow), level: ow?.level || 0, constellation: ow?.constellation || 0, meta: getCharacterMeta(key) };
    })
    .filter((c) => (state.rosterOwnership === 'owned' ? c.owned : true))
    .filter((c) => (state.rosterElement === 'All' ? true : c.meta.element === state.rosterElement))
    .filter((c) => (state.rosterRarity === 'All' ? true : String(c.meta.rarity || 5) === state.rosterRarity))
    .filter((c) => (state.rosterWeapon === 'All' ? true : c.meta.weaponType === state.rosterWeapon))
    .filter((c) => !q || c.meta.name.toLowerCase().includes(q))
    .sort((a, b) => Number(b.owned) - Number(a.owned) || b.level - a.level || a.meta.name.localeCompare(b.meta.name));
  return { list, ownedCount: ownedMap.size, totalCount: allKeys.length };
}

function renderRosterListHtml(list) {
  return list.length
    ? list
        .map(
          (c) => `
          <button type="button" class="ios-char-tile ${c.owned ? '' : 'is-unowned'}" data-el="${esc(String(c.meta.element || '').toLowerCase())}" data-open-char="${esc(c.key)}">
            ${renderAssetIcon('characters', c.key, c.meta.name, 'icon-md')}
            <div style="font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%;">${esc(c.meta.name)}</div>
            <div class="num text-muted" style="font-size:12px;">${c.owned ? `LV.${c.level} · C${c.constellation}` : 'UNOWNED'}</div>
          </button>`
        )
        .join('')
    : '<div class="ios-card text-muted" style="grid-column:1/-1;text-align:center;">No characters match your search.</div>';
}

function renderRosterScreen(account) {
  const { list, ownedCount, totalCount } = getFilteredRoster(account);
  const filterCount = [state.rosterElement !== 'All', state.rosterRarity !== 'All', state.rosterWeapon !== 'All'].filter(Boolean).length;

  return `
    <div class="ios-large-head">
      <h1 class="ios-large-title">Characters</h1>
      <span class="ios-badge num" id="ios-roster-count">${list.length}</span>
    </div>

    <div class="ios-segmented" role="group" aria-label="Character ownership">
      <button type="button" class="ios-seg-btn ${state.rosterOwnership === 'owned' ? 'active' : ''}" data-rown="owned" aria-pressed="${state.rosterOwnership === 'owned'}">Owned (${ownedCount})</button>
      <button type="button" class="ios-seg-btn ${state.rosterOwnership === 'all' ? 'active' : ''}" data-rown="all" aria-pressed="${state.rosterOwnership === 'all'}">All (${totalCount})</button>
    </div>

    <div class="ios-toolbar">
      <input type="search" id="ios-roster-search" class="ios-search" aria-label="Search characters" placeholder="Search characters..." value="${esc(state.rosterSearch)}" />
      <button type="button" id="ios-roster-filter-btn" class="ios-filter-btn ${filterCount ? 'has-active' : ''}">Filter${filterCount ? ` · ${filterCount}` : ''}</button>
    </div>

    <div class="ios-char-grid" id="ios-roster-results">
      ${renderRosterListHtml(list)}
    </div>
  `;
}

function renderDossierScreen(account, charKey) {
  const owned = (account.characters || []).find((c) => c.key === charKey) || null;
  const meta = getCharacterMeta(charKey);
  const elAttr = String(meta.element || '').toLowerCase();
  const liveWep = owned ? (account.weapons || []).find((w) => w.location === charKey) || owned.equippedWeapon || null : null;
  const acctArts = owned ? (account.artifacts || []).filter((a) => a.location === charKey) : [];
  const liveArts = acctArts.length ? acctArts : (owned?.equippedArtifacts || []);
  const savedLoadouts = owned ? getCharLoadouts(account, charKey) : [];
  const selectedId = state.selectedLoadoutByChar[charKey] || null;
  const activeLoadout = selectedId ? savedLoadouts.find((l) => l.id === selectedId) || null : null;
  if (selectedId && !activeLoadout) delete state.selectedLoadoutByChar[charKey];
  const activeProv = activeLoadout ? resolveLoadoutProvenance(activeLoadout, charKey, account) : null;

  const eqWep = activeLoadout ? (activeLoadout.weapon || null) : liveWep;
  const eqArts = activeLoadout ? (activeLoadout.artifacts || []) : liveArts;
  const wepMeta = eqWep ? getWeaponMeta(eqWep.key) : null;
  const kitData = getCharacterKit(charKey);
  const wepStats = eqWep ? getWeaponStats(eqWep.key) : null;
  const combat = owned ? computeCharacterCombatStats(owned, eqWep, eqArts, kitData, wepStats) : null;
  if (!kitData) ensureCharacterKitAndStats(charKey).then((k) => { if (k && state.pushedView?.charKey === charKey) renderApp(); });
  if (activeLoadout && eqWep?.key && !wepStats) ensureWeaponStats(eqWep.key).then((s) => { if (s && state.pushedView?.charKey === charKey) renderApp(); });

  const setCounts = {};
  eqArts.forEach((a) => { if (a.setKey) setCounts[a.setKey] = (setCounts[a.setKey] || 0) + 1; });
  const activeSets = Object.entries(setCounts)
    .filter(([, cnt]) => cnt >= 2)
    .map(([sk, cnt]) => `${cnt >= 4 ? '4pc' : '2pc'} ${splitPascal(sk)}`)
    .join(' · ');

  const slotOrder = ['flower', 'plume', 'sands', 'goblet', 'circlet'];
  const slotNames = { flower: 'Flower', plume: 'Plume', sands: 'Sands', goblet: 'Goblet', circlet: 'Circlet' };

  const renderWepProvPill = () => {
    if (!activeProv?.weaponStatus) return '';
    const ws = activeProv.weaponStatus;
    if (ws.status === 'equipped') return `<span class="ios-prov-pill is-ok num">On ${esc(meta.name)} ✓</span>`;
    if (ws.status === 'robbed') return `<button type="button" class="ios-prov-pill is-robbed num" data-open-char="${esc(ws.holderKey)}">Held by ${esc(getCharacterMeta(ws.holderKey).name)} →</button>`;
    return `<span class="ios-prov-pill is-bag num">In Vault</span>`;
  };

  return `
    <section class="ios-dossier-hero" data-el="${esc(elAttr)}">
      <div class="ios-dossier-splash">${renderGachaSplash(charKey, meta.name)}</div>
      <div class="ios-dossier-hero-inner">
        <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px;">
          <span class="ios-star-pill num" data-rarity="${meta.rarity || 5}">${meta.rarity || 5}★</span>
          <span class="ios-badge">${esc(meta.element || '')} · ${esc(meta.weaponType || '')}</span>
          ${owned ? `<span class="ios-badge num text-gold">LV.${owned.level || 1}</span>` : ''}
        </div>
        <h1 class="ios-dossier-name">${esc(meta.name).toUpperCase()}</h1>
        ${activeSets ? `<div style="font-size:13px;color:var(--ios-text-2);margin-top:6px;">${esc(activeSets)}</div>` : ''}
        <div class="ios-const-bar">
          ${[1, 2, 3, 4, 5, 6].map((n) => `<div class="ios-const-pip num ${(owned?.constellation || 0) >= n ? 'is-on' : ''}">C${n}</div>`).join('')}
        </div>
      </div>
    </section>

    ${
      owned
        ? `<div class="ios-section-head">
             <h2 class="ios-section-title">Saved Loadouts</h2>
             ${
               !isReadOnly()
                 ? `<button type="button" class="ios-back-btn" id="ios-loadout-save" style="font-size:13.5px;min-height:32px;" ${savedLoadouts.length >= MAX_LOADOUTS_PER_CHAR || (!liveArts.length && !liveWep) ? 'disabled' : ''}>+ Save (${savedLoadouts.length}/${MAX_LOADOUTS_PER_CHAR})</button>`
                 : ''
             }
           </div>
           <div class="ios-card">
             <div class="ios-loadout-wrap">
               <button type="button" class="ios-loadout-pill num ${!activeLoadout ? 'active' : ''}" data-ios-loadout="">Live Build</button>
               ${savedLoadouts
                 .map((l) => {
                   const pr = resolveLoadoutProvenance(l, charKey, account);
                   const isSel = activeLoadout?.id === l.id;
                   const tagCls = pr.robbedCount > 0 ? 'is-robbed' : pr.onOwnerCount === pr.totalPieces && pr.totalPieces > 0 ? 'is-ok' : 'is-bag';
                   const tagTxt = pr.robbedCount > 0 ? `${pr.robbedCount} robbed` : `${pr.onOwnerCount}/${pr.totalPieces}${pr.onOwnerCount === pr.totalPieces && pr.totalPieces > 0 ? ' ✓' : ''}`;
                   return `<button type="button" class="ios-loadout-pill num ${isSel ? 'active' : ''}" data-ios-loadout="${esc(l.id)}">
                     <span>${esc(l.name)}</span>
                     <span class="ios-prov-pill ${tagCls}">${esc(tagTxt)}</span>
                   </button>`;
                 })
                 .join('')}
             </div>
             ${
               activeLoadout && activeProv
                 ? `<div class="ios-loadout-banner">
                      <div class="num text-muted" style="font-size:12.5px;">
                        <strong class="text-gold">${esc(activeLoadout.name)}</strong> · ${activeProv.onOwnerCount}/${activeProv.totalPieces} on ${esc(meta.name)}${activeProv.robbedCount ? ` · ${activeProv.robbedCount} robbed` : ''}${activeProv.bagCount ? ` · ${activeProv.bagCount} in Bag` : ''}
                      </div>
                      ${!isReadOnly() ? `<button type="button" class="ios-btn ios-btn-secondary ios-btn-sm" id="ios-loadout-manage">Manage</button>` : ''}
                    </div>`
                 : ''
             }
           </div>`
        : ''
    }

    ${
      combat
        ? `<div class="ios-section-head">
             <h2 class="ios-section-title">${activeLoadout ? `Archived Stats · ${esc(activeLoadout.name)}` : 'Combat Attributes'}</h2>
             <span class="ios-badge num text-gold">${(combat.subCv || 0).toFixed(1)} CV</span>
           </div>
           <section class="ios-stat-grid">
             <div class="ios-stat-card"><span class="text-muted">HP</span><strong class="num">${Math.round(combat.maxHp || 0).toLocaleString()}</strong></div>
             <div class="ios-stat-card"><span class="text-muted">ATK</span><strong class="num">${Math.round(combat.totalAtk || 0).toLocaleString()}</strong></div>
             <div class="ios-stat-card"><span class="text-muted">EM</span><strong class="num">${Math.round(combat.em || 0).toLocaleString()}</strong></div>
             <div class="ios-stat-card"><span class="text-muted">ER%</span><strong class="num">${(combat.er || 100).toFixed(1)}%</strong></div>
             <div class="ios-stat-card"><span class="text-muted">CRIT</span><strong class="num">${(combat.critRate || 5).toFixed(1)}% / ${(combat.critDmg || 50).toFixed(1)}%</strong></div>
             <div class="ios-stat-card"><span class="text-muted">${esc(meta.element || 'DMG')}</span><strong class="num">${(combat.dmgBonus || 0).toFixed(1)}%</strong></div>
           </section>`
        : ''
    }

    ${
      eqWep && wepMeta
        ? `<div class="ios-section-head"><h2 class="ios-section-title">${activeLoadout ? 'Archived Weapon' : 'Equipped Weapon'}</h2></div>
           <div class="ios-group">
             <div class="ios-row" style="justify-content:space-between;">
               <button type="button" id="ios-dossier-wep" style="display:flex;align-items:center;gap:12px;flex:1;min-width:0;border:none;background:transparent;color:inherit;padding:0;text-align:left;cursor:pointer;">
                 ${renderAssetIcon('weapons', eqWep.key, wepMeta.name, 'icon-sm')}
                 <div style="min-width:0;flex:1;">
                   <div style="font-weight:600;font-size:15px;">${esc(wepMeta.name)}</div>
                   <div class="num text-muted" style="font-size:13px;">LV.${eqWep.level || 1} · R${eqWep.refinement || 1}</div>
                 </div>
               </button>
               ${activeLoadout ? renderWepProvPill() : '<span class="text-gold" style="font-size:18px;">›</span>'}
             </div>
           </div>`
        : ''
    }

    <div class="ios-section-head">
      <h2 class="ios-section-title">${activeLoadout ? 'Archived Artifacts' : 'Equipped Artifacts'}</h2>
      <span class="num text-muted" style="font-size:12.5px;">${eqArts.length} / 5</span>
    </div>
    <div class="ios-group">
      ${slotOrder
        .map((slot) => {
          const art = eqArts.find((a) => a.slotKey === slot);
          if (!art) {
            return `<div class="ios-row ios-row-static" style="opacity:0.5;"><div style="width:40px;text-align:center;" class="num text-muted">—</div><div>${slotNames[slot]} · Unequipped</div></div>`;
          }
          const icon = getArtifactIcon(art.setKey, art.slotKey);
          const mainVal = getArtifactMainStatValue(art.mainStatKey, art.level, art.rarity);
          const subs = (art.substats || [])
            .map((s) => `${shortStat(s.key)} ${fmtStatVal(s.key, s.value)}`)
            .join(' · ');
          const cv = (art.substats || []).reduce((acc, s) => acc + (s.key === 'critRate_' ? (Number(s.value) || 0) * 2 : s.key === 'critDMG_' ? Number(s.value) || 0 : 0), 0);
          const pStat = activeProv ? activeProv.pieceStatus.get(slot) : null;
          const provPill = pStat
            ? pStat.status === 'equipped'
              ? `<span class="ios-prov-pill is-ok num">On ${esc(meta.name)} ✓</span>`
              : pStat.status === 'robbed'
                ? `<button type="button" class="ios-prov-pill is-robbed num" data-open-char="${esc(pStat.holderKey)}">Held by ${esc(getCharacterMeta(pStat.holderKey).name)} →</button>`
                : `<span class="ios-prov-pill is-bag num">In Bag</span>`
            : '';
          return `
            <div class="ios-row ios-row-static" style="align-items:flex-start;">
              ${icon ? `<img src="${icon}" alt="${esc(slotNames[slot])}" class="ios-icon-sm" loading="lazy" />` : `<div style="width:40px;"></div>`}
              <div style="min-width:0;flex:1;">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                  <strong style="font-size:14.5px;">${esc(shortStat(art.mainStatKey))} ${esc(fmtStatVal(art.mainStatKey, mainVal))}</strong>
                  <span class="num text-gold" style="font-size:13px;">+${art.level ?? 20}${cv > 0 ? ` · ${cv.toFixed(1)} CV` : ''}</span>
                </div>
                <div class="text-muted" style="font-size:12px;margin-top:2px;">${esc(slotNames[slot])} · ${esc(splitPascal(art.setKey))}</div>
                ${subs ? `<div class="num" style="font-size:12px;color:var(--ios-text-2);margin-top:4px;line-height:1.35;">${esc(subs)}</div>` : ''}
                ${provPill ? `<div style="margin-top:6px;">${provPill}</div>` : ''}
              </div>
            </div>`;
        })
        .join('')}
    </div>
  `;
}

/* ---------- Screen 4: Armory ---------- */
function getFilteredArmory(account) {
  const owned = (account.weapons || []).map((w) => ({ ...w, owned: true }));
  const ownedSet = new Set(owned.map((w) => w.key));
  const unowned = getAllWeaponKeys().filter((k) => !ownedSet.has(k)).map((k) => ({ key: k, owned: false, level: 0, refinement: 1, location: '' }));
  const all = [...owned, ...unowned];
  const q = state.armorySearch.trim().toLowerCase();

  return all
    .filter((w) => (state.armoryOwnership === 'owned' ? w.owned : true))
    .filter((w) => (state.armoryCustody === 'issued' ? w.owned && Boolean(w.location) : state.armoryCustody === 'vault' ? w.owned && !w.location : true))
    .filter((w) => {
      const m = getWeaponMeta(w.key);
      if (state.armoryRarity !== 'All' && String(m.rarity || 4) !== state.armoryRarity) return false;
      if (state.armoryType !== 'All' && m.weaponType !== state.armoryType) return false;
      if (q) {
        const holder = w.location ? getCharacterMeta(w.location).name.toLowerCase() : '';
        return m.name.toLowerCase().includes(q) || holder.includes(q);
      }
      return true;
    })
    .sort((a, b) => Number(b.owned) - Number(a.owned) || (b.level || 0) - (a.level || 0) || (getWeaponMeta(b.key).rarity || 0) - (getWeaponMeta(a.key).rarity || 0));
}

function renderArmoryListHtml(list) {
  if (!list.length) {
    return '<div class="ios-card text-muted" style="text-align:center;">No weapons match your filter.</div>';
  }
  return state.armoryLayout === 'grid'
    ? `<div class="ios-wep-grid">
         ${list
           .map((w, idx) => {
             const m = getWeaponMeta(w.key);
             const rar = Number(m.rarity) || 4;
             const holder = w.owned && w.location ? getCharacterMeta(w.location).name : '';
             return `
               <button type="button" class="ios-wep-card" data-open-wep="${idx}">
                 <div style="display:flex;align-items:center;justify-content:space-between;">
                   ${renderAssetIcon('weapons', w.key, m.name, 'icon-sm')}
                   <span class="ios-star-pill num" data-rarity="${rar}">${rar}★</span>
                 </div>
                 <div style="font-size:13.5px;font-weight:600;line-height:1.25;">${esc(m.name)}</div>
                 <div class="num text-muted" style="font-size:12px;">${w.owned ? `LV.${w.level || 1} · R${w.refinement || 1}` : 'ARCHIVE'}</div>
                 <div class="num ${holder ? 'text-cyan' : 'text-amber'}" style="font-size:12px;">${holder ? esc(holder) : w.owned ? 'IN VAULT' : ''}</div>
               </button>`;
           })
           .join('')}
       </div>`
    : `<div class="ios-group">
         ${list
           .map((w, idx) => {
             const m = getWeaponMeta(w.key);
             const rar = Number(m.rarity) || 4;
             const holder = w.owned && w.location ? getCharacterMeta(w.location).name : '';
             return `
               <button type="button" class="ios-row ios-wep-row" data-open-wep="${idx}">
                 ${renderAssetIcon('weapons', w.key, m.name, 'icon-sm')}
                 <div style="min-width:0;flex:1;">
                   <div style="display:flex;align-items:center;gap:6px;">
                     <strong style="font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(m.name)}</strong>
                     <span class="ios-star-pill num" data-rarity="${rar}">${rar}★</span>
                   </div>
                   <div class="num text-muted" style="font-size:12.5px;margin-top:2px;">${w.owned ? `LV.${w.level || 1} · R${w.refinement || 1}` : 'ARCHIVE'}</div>
                 </div>
                 <span class="num ${holder ? 'text-cyan' : 'text-amber'}" style="font-size:12.5px;font-weight:600;flex-shrink:0;">${holder ? esc(holder) : w.owned ? 'IN VAULT' : ''}</span>
               </button>`;
           })
           .join('')}
       </div>`;
}

function renderArmoryScreen(account) {
  const list = getFilteredArmory(account);
  const filterCount = [state.armoryCustody !== 'all', state.armoryRarity !== 'All', state.armoryType !== 'All'].filter(Boolean).length;

  return `
    <div class="ios-large-head">
      <h1 class="ios-large-title">Armory</h1>
      <span class="ios-badge num" id="ios-armory-count">${list.length}</span>
    </div>

    <div class="ios-segmented" role="group" aria-label="Weapon ownership">
      <button type="button" class="ios-seg-btn ${state.armoryOwnership === 'owned' ? 'active' : ''}" data-aown="owned" aria-pressed="${state.armoryOwnership === 'owned'}">Owned (${(account.weapons || []).length})</button>
      <button type="button" class="ios-seg-btn ${state.armoryOwnership === 'all' ? 'active' : ''}" data-aown="all" aria-pressed="${state.armoryOwnership === 'all'}">All Weapons</button>
    </div>

    <div class="ios-toolbar">
      <input type="search" id="ios-armory-search" class="ios-search" aria-label="Filter weapons or holder" placeholder="Filter weapons or holder..." value="${esc(state.armorySearch)}" />
      <button type="button" id="ios-armory-filter-btn" class="ios-filter-btn ${filterCount ? 'has-active' : ''}">Filter${filterCount ? ` · ${filterCount}` : ''}</button>
    </div>

    <div id="ios-armory-results">${renderArmoryListHtml(list)}</div>
  `;
}

/* ---------- Screen 5: Teams ---------- */
function renderTeamsScreen(account) {
  const teams = account.teams || [];
  const charMap = new Map((account.characters || []).map((c) => [c.key, c]));

  return `
    <div class="ios-large-head">
      <h1 class="ios-large-title">Teams</h1>
      <span class="ios-badge num">${teams.length} REELS</span>
    </div>

    ${
      teams.length
        ? teams
            .map((t, idx) => {
              const members = (t.members || []).slice(0, 4);
              return `
                <article class="ios-card">
                  <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;">
                    <strong style="font-family:var(--ios-font-display);font-size:17px;letter-spacing:0.04em;">${esc(t.name || `REEL ${idx + 1}`).toUpperCase()}</strong>
                    <span class="ios-badge num">REEL ${String(idx + 1).padStart(2, '0')}</span>
                  </div>
                  <div class="ios-party-grid">
                    ${members
                      .map((m) => {
                        const cm = getCharacterMeta(m.characterKey);
                        const ow = charMap.get(m.characterKey);
                        return `
                          <button type="button" class="ios-party-slot" data-el="${esc(String(cm.element || '').toLowerCase())}" data-open-char="${esc(m.characterKey)}">
                            ${renderAssetIcon('characters', m.characterKey, cm.name, 'icon-xs')}
                            <div style="min-width:0;">
                              <div style="font-size:13.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(cm.name)}</div>
                              <div class="num text-muted" style="font-size:11.5px;">${ow ? `LV.${ow.level || 1} · C${ow.constellation || 0}` : 'UNOWNED'}</div>
                            </div>
                          </button>`;
                      })
                      .join('')}
                  </div>
                  ${t.testLab?.rotationFeel ? `<div class="num text-muted" style="margin-top:12px;padding-top:10px;border-top:0.5px solid var(--ios-hairline);font-size:12.5px;">${esc(t.testLab.rotationFeel)}</div>` : ''}
                </article>`;
            })
            .join('')
        : `<div class="ios-card text-muted" style="text-align:center;padding:28px 16px;">No saved squads yet.</div>`
    }
  `;
}

/* ---------- Pushed Screen: Vault ---------- */
function getFilteredVault(account) {
  const inv = account.inventory || {};
  const patchCal = getPatchCalendarInfo(state.serverId);
  const queue = sortAndLabelPrefarmQueue(account.prefarmQueue || []);
  const sharedPool = calculatePrioritySharedPool(queue, inv, account.wallet || null, patchCal.inGameDay);
  const neededMap = new Map((Array.isArray(sharedPool) ? sharedPool : []).map((i) => [i.key, i.neededTotal || 0]));
  const q = state.vaultSearch.trim().toLowerCase();

  return Object.entries(inv)
    .map(([key, val]) => {
      const meta = getMaterialMeta(key);
      const owned = typeof val === 'number' ? val : Number(val?.count ?? val?.raw_count ?? 0) || 0;
      const needed = neededMap.get(key) || 0;
      return { key, name: meta?.name || splitPascal(key), rarity: Number(meta?.rarity) || 3, category: classifyMatCategory(meta, key), owned, needed, net: owned - needed };
    })
    .filter((r) => (state.vaultCategory === 'All' ? true : state.vaultCategory === 'Deficit' ? r.needed > 0 && r.net < 0 : r.category === state.vaultCategory))
    .filter((r) => !q || r.name.toLowerCase().includes(q) || r.category.toLowerCase().includes(q))
    .sort((a, b) => (a.needed && a.net < 0 ? -1 : 0) - (b.needed && b.net < 0 ? -1 : 0) || b.needed - a.needed || b.rarity - a.rarity || a.name.localeCompare(b.name));
}

function renderVaultListHtml(rows) {
  return rows.length
    ? rows
        .slice(0, 160)
        .map(
          (r) => `
          <button type="button" class="ios-vault-tile ${r.needed && r.net < 0 ? 'is-deficit' : ''}" data-open-mat="${esc(r.key)}" data-mat-need="${r.needed}">
            <div style="display:flex;justify-content:space-between;font-size:11px;" class="num">
              <span class="text-muted">${esc(r.category)}</span>
              ${r.needed ? `<span class="${r.net < 0 ? 'text-coral' : 'text-mint'}">${r.net < 0 ? r.net.toLocaleString() : '✓'}</span>` : `<span class="text-muted">${r.rarity}★</span>`}
            </div>
            <div style="display:flex;align-items:center;gap:8px;min-width:0;">
              ${renderAssetIcon('materials', r.key, r.name, 'icon-xs')}
              <span style="font-size:13px;font-weight:600;line-height:1.25;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;">${esc(r.name)}</span>
            </div>
            <div style="display:flex;justify-content:space-between;padding-top:6px;border-top:0.5px solid var(--ios-hairline);font-size:12px;" class="num">
              <span class="text-muted">BAG</span>
              <strong>${r.owned.toLocaleString()}</strong>
            </div>
          </button>`
        )
        .join('')
    : '<div class="ios-card text-muted" style="grid-column:1/-1;text-align:center;">No materials match your search.</div>';
}

function renderVaultScreen(account) {
  const rows = getFilteredVault(account);
  return `
    <div class="ios-toolbar">
      <input type="search" id="ios-vault-search" class="ios-search" aria-label="Search vault materials" placeholder="Search materials..." value="${esc(state.vaultSearch)}" />
      <button type="button" id="ios-vault-filter-btn" class="ios-filter-btn ${state.vaultCategory !== 'All' ? 'has-active' : ''}">${state.vaultCategory === 'All' ? 'Category' : esc(state.vaultCategory)}</button>
    </div>

    <div class="ios-vault-grid" id="ios-vault-results">
      ${renderVaultListHtml(rows)}
    </div>
  `;
}

/* ---------- Main App Shell Renderer & Gestures ---------- */
let gesturesBound = false;
function bindGlobalIosGestures() {
  if (gesturesBound) return;
  gesturesBound = true;

  // Collapse Large Title into Nav Bar on scroll
  window.addEventListener('scroll', () => {
    const bar = document.getElementById('ios-navbar');
    if (bar) bar.classList.toggle('is-scrolled', window.scrollY > 24);
  }, { passive: true });

  // Left-edge swipe-right to pop detail views
  let ex = 0, ey = 0, edgeActive = false;
  document.addEventListener('touchstart', (e) => {
    if (!state.pushedView || e.touches.length !== 1 || activeSheetBackdrop) return;
    if (e.touches[0].clientX <= 28) { ex = e.touches[0].clientX; ey = e.touches[0].clientY; edgeActive = true; }
  }, { passive: true });
  document.addEventListener('touchend', (e) => {
    if (!edgeActive) return;
    edgeActive = false;
    const t = e.changedTouches[0];
    if (t && t.clientX - ex > 64 && Math.abs(t.clientY - ey) < 52 && state.pushedView) {
      state.pushedView = null;
      renderApp();
    }
  }, { passive: true });
  document.addEventListener('touchcancel', () => { edgeActive = false; }, { passive: true });

  // Native iOS Pull-to-Refresh (UIRefreshControl)
  const ptr = document.createElement('div');
  ptr.id = 'ios-ptr';
  ptr.className = 'ios-ptr';
  ptr.innerHTML = `<div class="ios-ptr-pill"><span class="ios-spinner" aria-hidden="true"></span><span class="ios-ptr-lbl">Pull to refresh</span></div>`;
  document.body.appendChild(ptr);
  const lbl = ptr.querySelector('.ios-ptr-lbl');
  const spn = ptr.querySelector('.ios-spinner');
  let px = 0, py = 0, pull = 0, active = false, loading = false;
  const resetPtr = () => {
    active = false; pull = 0;
    ptr.classList.remove('is-dragging', 'is-ready', 'is-loading');
    ptr.style.transform = 'translate3d(-50%, -48px, 0)';
    ptr.style.opacity = '0';
    if (spn) spn.style.transform = '';
    if (lbl) lbl.textContent = 'Pull to refresh';
  };
  document.addEventListener('touchstart', (e) => {
    if (loading || e.touches.length !== 1 || window.scrollY > 2 || activeSheetBackdrop) return;
    px = e.touches[0].clientX; py = e.touches[0].clientY; pull = 0; active = true;
  }, { passive: true });
  document.addEventListener('touchmove', (e) => {
    if (!active || loading || e.touches.length !== 1) return;
    if (window.scrollY > 2) return resetPtr();
    const dx = Math.abs(e.touches[0].clientX - px);
    const dy = e.touches[0].clientY - py;
    if (dy <= 10 || dy < dx * 1.4) { if (pull > 0) resetPtr(); return; }
    pull = Math.min(88, Math.pow(dy, 0.82));
    const ready = pull >= 62;
    ptr.classList.add('is-dragging');
    ptr.classList.toggle('is-ready', ready);
    ptr.style.transform = `translate3d(-50%, ${Math.round(pull - 46)}px, 0)`;
    ptr.style.opacity = String(Math.min(1, pull / 42));
    if (spn) spn.style.transform = `rotate(${Math.round(pull * 4)}deg)`;
    if (lbl) lbl.textContent = ready ? 'Release to refresh' : 'Pull to refresh';
  }, { passive: true });
  document.addEventListener('touchend', async () => {
    if (!active || loading) return;
    const go = pull >= 62;
    active = false;
    if (!go) return resetPtr();
    loading = true;
    ptr.classList.remove('is-dragging', 'is-ready');
    ptr.classList.add('is-loading');
    ptr.style.transform = 'translate3d(-50%, 10px, 0)';
    ptr.style.opacity = '1';
    if (spn) spn.style.transform = '';
    if (lbl) lbl.textContent = 'Refreshing archive...';
    try { await refreshLiveAccount(); } finally {
      setTimeout(() => { loading = false; resetPtr(); }, 300);
    }
  }, { passive: true });
  document.addEventListener('touchcancel', () => { if (!loading) resetPtr(); }, { passive: true });
}

let shellMounted = false;

function ensureShellMounted(root) {
  if (shellMounted && root.querySelector('#ios-main')) return;
  shellMounted = true;
  root.innerHTML = `
    <div class="ios-shell">
      <header id="ios-navbar" class="ios-navbar">
        <div class="ios-nav-left" id="ios-nav-left"></div>
        <div class="ios-nav-center" id="ios-nav-center"></div>
        <div class="ios-nav-right" id="ios-nav-right"></div>
      </header>
      <div id="ios-ro-slot"></div>
      <main id="ios-main" class="ios-main"></main>
      <nav class="ios-tabbar" id="ios-tabbar" aria-label="Primary Tabs">
        ${[
          ['hud', 'Today', '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>'],
          ['prefarm', 'Prefarm', '<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>'],
          ['roster', 'Characters', '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>'],
          ['armory', 'Armory', '<path d="M14.5 17.5L3 6V3h3l11.5 11.5"/><path d="M13 19l6-6"/><path d="M16 16l4 4"/>'],
          ['teams', 'Teams', '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>']
        ]
          .map(
            ([id, label, svg]) => `
            <button type="button" class="ios-tab-btn" data-tab="${id}" aria-current="false">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${svg}</svg>
              <span>${label}</span>
            </button>`
          )
          .join('')}
      </nav>
    </div>
  `;

  root.querySelectorAll('#ios-tabbar [data-tab]').forEach((b) =>
    b.addEventListener('click', () => {
      const next = b.dataset.tab;
      if (state.activeTab === next && !state.pushedView) {
        window.scrollTo({ top: 0, behavior: 'smooth' });
        return;
      }
      state.activeTab = next;
      state.pushedView = null;
      renderApp();
      window.scrollTo(0, 0);
    })
  );
}

function bindCharOpeners(scopeEl) {
  scopeEl.querySelectorAll('[data-open-char]').forEach((b) =>
    b.addEventListener('click', () => {
      state.pushedView = { type: 'dossier', charKey: b.dataset.openChar };
      renderApp();
      window.scrollTo(0, 0);
    })
  );
}

function bindMatOpeners(scopeEl) {
  scopeEl.querySelectorAll('[data-open-mat]').forEach((b) =>
    b.addEventListener('click', () => openMaterialSheet(b.dataset.openMat, Number(b.dataset.matNeed || 0)))
  );
}

function bindArmoryOpeners(scopeEl, filteredWeps) {
  scopeEl.querySelectorAll('[data-open-wep]').forEach((b) =>
    b.addEventListener('click', () => {
      const idx = Number(b.dataset.openWep);
      if (filteredWeps[idx]) openWeaponSheet(filteredWeps[idx], filteredWeps, idx);
    })
  );
}

function renderApp() {
  const root = document.getElementById('ios-app');
  const account = getActiveAccount();
  if (!root || !account) return;
  root.hidden = false;
  bindGlobalIosGestures();
  ensureShellMounted(root);

  const isDetail = Boolean(state.pushedView);
  const centerTitle = isDetail
    ? state.pushedView.type === 'vault'
      ? 'Vault'
      : getCharacterMeta(state.pushedView.charKey).name
    : TAB_TITLES[state.activeTab] || 'AaruDB';

  // Update Nav Bar in place (zero shell teardown)
  const navbar = document.getElementById('ios-navbar');
  const navLeft = document.getElementById('ios-nav-left');
  const navCenter = document.getElementById('ios-nav-center');
  const navRight = document.getElementById('ios-nav-right');
  const roSlot = document.getElementById('ios-ro-slot');
  const main = document.getElementById('ios-main');

  navbar.classList.toggle('is-detail', isDetail);
  navbar.classList.toggle('is-scrolled', window.scrollY > 24);
  navCenter.textContent = centerTitle;

  navLeft.innerHTML = isDetail
    ? `<button type="button" class="ios-back-btn" id="ios-nav-back">
         <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"/></svg>
         <span>${esc(TAB_TITLES[state.activeTab] || 'Back')}</span>
       </button>`
    : `<button type="button" class="ios-brand-btn" id="ios-nav-home" aria-label="Go to Today">
         <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="var(--ios-gold)" stroke-width="1.8" aria-hidden="true"><polygon points="12 3 20 12 12 21 4 12"/><circle cx="12" cy="12" r="2" fill="var(--ios-gold)"/></svg>
         <span>AARUDB</span>
         <span class="ios-sync-dot ${isReadOnly() ? 'is-readonly' : ''}" aria-hidden="true"></span>
       </button>`;

  navRight.innerHTML = `
    ${!isDetail && state.activeTab === 'prefarm' && !isReadOnly() ? `<button type="button" class="ios-icon-btn text-gold" id="ios-nav-add" aria-label="Add prefarm target" style="font-size:20px;font-weight:700;">+</button>` : ''}
    ${
      !isDetail || state.pushedView?.type !== 'vault'
        ? `<button type="button" class="ios-icon-btn" id="ios-nav-vault" aria-label="Open Vault">
             <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></svg>
           </button>`
        : ''
    }
    <button type="button" class="ios-icon-btn" id="ios-nav-profile" aria-label="Account and settings">
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 4-6 8-6s8 2 8 6"/></svg>
    </button>
  `;

  roSlot.innerHTML = isReadOnly()
    ? `<div class="ios-readonly-bar">
         <span>Read-Only · ${esc(account.displayName || state.partnerUser)}</span>
         <button type="button" class="ios-btn ios-btn-secondary ios-btn-sm" id="ios-exit-ro">My Account</button>
       </div>`
    : '';

  // Sync Tab Bar active state without tearing down DOM
  root.querySelectorAll('#ios-tabbar [data-tab]').forEach((b) => {
    const isAct = !isDetail && state.activeTab === b.dataset.tab;
    b.classList.toggle('active', isAct);
    b.setAttribute('aria-current', isAct ? 'page' : 'false');
  });

  // Render active screen into #ios-main
  main.classList.toggle('is-flush-top', state.pushedView?.type === 'dossier');
  main.innerHTML = isDetail
    ? state.pushedView.type === 'vault'
      ? renderVaultScreen(account)
      : renderDossierScreen(account, state.pushedView.charKey)
    : state.activeTab === 'hud'
      ? renderTodayScreen(account)
      : state.activeTab === 'prefarm'
        ? renderPrefarmScreen(account)
        : state.activeTab === 'roster'
          ? renderRosterScreen(account)
          : state.activeTab === 'armory'
            ? renderArmoryScreen(account)
            : renderTeamsScreen(account);

  // Wire Nav & Read-Only Chrome
  navLeft.querySelector('#ios-nav-back')?.addEventListener('click', () => { state.pushedView = null; renderApp(); });
  navLeft.querySelector('#ios-nav-home')?.addEventListener('click', () => { state.activeTab = 'hud'; state.pushedView = null; renderApp(); window.scrollTo({ top: 0, behavior: 'smooth' }); });
  navRight.querySelector('#ios-nav-vault')?.addEventListener('click', () => { state.pushedView = { type: 'vault' }; renderApp(); window.scrollTo(0, 0); });
  navRight.querySelector('#ios-nav-profile')?.addEventListener('click', openProfileSheet);
  navRight.querySelector('#ios-nav-add')?.addEventListener('click', () => openAddTargetSheet(account));
  roSlot.querySelector('#ios-exit-ro')?.addEventListener('click', () => {
    state.viewingPartner = false;
    state.partnerAccount = null;
    state.partnerUser = null;
    setReadOnlyViewState(false);
    state.pushedView = null;
    renderApp();
  });

  main.querySelectorAll('[data-jump-tab]').forEach((b) =>
    b.addEventListener('click', () => {
      state.activeTab = b.dataset.jumpTab;
      state.pushedView = null;
      renderApp();
      window.scrollTo(0, 0);
    })
  );

  // Today events
  main.querySelector('#ios-toggle-domains')?.addEventListener('click', () => { state.todayDomainsExpanded = !state.todayDomainsExpanded; renderApp(); });
  main.querySelector('#ios-open-wish-planner')?.addEventListener('click', () => openWishPlannerSheet(account));

  // Prefarm events
  main.querySelectorAll('[data-pf-step]').forEach((b) =>
    b.addEventListener('click', () => {
      const id = b.dataset.pfId, f = b.dataset.pfF, d = Number(b.dataset.pfStep);
      const next = (account.prefarmQueue || []).map((item) => {
        if (item.id !== id) return item;
        if (f === 'lv') return { ...item, targetLevel: Math.max(1, Math.min(90, (item.targetLevel || 90) + d * 10)) };
        const t = getTargetTalentTuple(item);
        const idx = f === 'a' ? 0 : f === 'e' ? 1 : 2;
        t[idx] = Math.max(1, Math.min(10, (t[idx] || 9) + d));
        return { ...item, targetTalent: { auto: t[0], skill: t[1], burst: t[2] }, targetTalents: t };
      });
      commitPrefarmQueue(next, 350);
    })
  );
  main.querySelectorAll('[data-pf-pair]').forEach((sel) =>
    sel.addEventListener('change', () => {
      const id = sel.dataset.pfPair, wk = sel.value || '';
      const next = (account.prefarmQueue || []).map((item) =>
        item.id === id ? { ...item, weaponKey: wk, weaponCurrentLevel: 1, weaponTargetLevel: 90 } : item
      );
      commitPrefarmQueue(next);
    })
  );
  main.querySelectorAll('[data-pf-move]').forEach((b) =>
    b.addEventListener('click', () => {
      const list = [...(account.prefarmQueue || [])];
      const i = list.findIndex((x) => x.id === b.dataset.pfId);
      const j = b.dataset.pfMove === 'up' ? i - 1 : i + 1;
      if (i >= 0 && j >= 0 && j < list.length) {
        [list[i], list[j]] = [list[j], list[i]];
        commitPrefarmQueue(list);
      }
    })
  );
  main.querySelectorAll('[data-pf-del]').forEach((b) =>
    b.addEventListener('click', () => commitPrefarmQueue((account.prefarmQueue || []).filter((x) => x.id !== b.dataset.pfDel)))
  );

  // Material Sheet trigger (Prefarm + Vault)
  bindMatOpeners(main);

  // Roster events (isolated search results update — keeps iOS keyboard open!)
  main.querySelectorAll('[data-rown]').forEach((b) => b.addEventListener('click', () => { state.rosterOwnership = b.dataset.rown; renderApp(); }));
  const debRosterSearch = debounce(() => {
    const resEl = document.getElementById('ios-roster-results');
    const cntEl = document.getElementById('ios-roster-count');
    if (!resEl) return;
    const { list } = getFilteredRoster(account);
    resEl.innerHTML = renderRosterListHtml(list);
    if (cntEl) cntEl.textContent = String(list.length);
    bindCharOpeners(resEl);
  }, 110);
  main.querySelector('#ios-roster-search')?.addEventListener('input', (e) => { state.rosterSearch = e.target.value; debRosterSearch(); });
  main.querySelector('#ios-roster-filter-btn')?.addEventListener('click', () => {
    openSheet({
      title: 'Filter Characters',
      html: `
        <div><div class="ios-field-label" style="margin-bottom:8px;">Element</div><div class="ios-pill-wrap">${['All', 'Pyro', 'Hydro', 'Electro', 'Cryo', 'Anemo', 'Geo', 'Dendro'].map((el) => `<button type="button" class="ios-pill ${state.rosterElement === el ? 'active' : ''}" data-rf-el="${el}">${el}</button>`).join('')}</div></div>
        <div><div class="ios-field-label" style="margin-bottom:8px;">Rarity</div><div class="ios-pill-wrap">${['All', '5', '4'].map((r) => `<button type="button" class="ios-pill ${state.rosterRarity === r ? 'active' : ''}" data-rf-rar="${r}">${r === 'All' ? 'All' : `${r}★`}</button>`).join('')}</div></div>
        <div><div class="ios-field-label" style="margin-bottom:8px;">Weapon Type</div><div class="ios-pill-wrap">${['All', 'Sword', 'Claymore', 'Polearm', 'Bow', 'Catalyst'].map((w) => `<button type="button" class="ios-pill ${state.rosterWeapon === w ? 'active' : ''}" data-rf-wep="${w}">${w}</button>`).join('')}</div></div>
        <button type="button" class="ios-btn ios-btn-secondary" id="ios-rf-reset">Reset Filters</button>
      `,
      onMount: (body) => {
        body.querySelectorAll('[data-rf-el]').forEach((b) => b.addEventListener('click', () => { state.rosterElement = b.dataset.rfEl; closeSheet(); renderApp(); }));
        body.querySelectorAll('[data-rf-rar]').forEach((b) => b.addEventListener('click', () => { state.rosterRarity = b.dataset.rfRar; closeSheet(); renderApp(); }));
        body.querySelectorAll('[data-rf-wep]').forEach((b) => b.addEventListener('click', () => { state.rosterWeapon = b.dataset.rfWep; closeSheet(); renderApp(); }));
        body.querySelector('#ios-rf-reset')?.addEventListener('click', () => { state.rosterElement = 'All'; state.rosterRarity = 'All'; state.rosterWeapon = 'All'; closeSheet(); renderApp(); });
      }
    });
  });

  // Character Dossier trigger (Roster + Teams)
  bindCharOpeners(main);
  main.querySelector('#ios-dossier-wep')?.addEventListener('click', () => {
    const ck = state.pushedView?.charKey;
    const ow = (account.characters || []).find((c) => c.key === ck);
    const selId = state.selectedLoadoutByChar[ck];
    const activeL = selId ? getCharLoadouts(account, ck).find((l) => l.id === selId) : null;
    const w = activeL ? activeL.weapon : (account.weapons || []).find((x) => x.location === ck) || ow?.equippedWeapon;
    if (w) openWeaponSheet({ ...w, owned: true });
  });

  // Mobile Artifact Loadouts handlers
  const persistMobileWallet = async (nextWallet, toastMsg) => {
    account.wallet = nextWallet;
    renderApp();
    if (state.isPreviewDemo) {
      showToast(toastMsg);
      return;
    }
    try {
      await saveAccountSection(state.sessionUser, 'wallet', account.wallet);
      showToast(toastMsg);
    } catch (err) {
      if (isSessionExpiredError(err)) return handleSessionExpired();
      showToast(`Loadout sync failed: ${err.message}`, { isError: true });
    }
  };

  main.querySelectorAll('[data-ios-loadout]').forEach((b) =>
    b.addEventListener('click', () => {
      const ck = state.pushedView?.charKey;
      if (!ck) return;
      const lid = b.dataset.iosLoadout || '';
      if (lid) state.selectedLoadoutByChar[ck] = lid;
      else delete state.selectedLoadoutByChar[ck];
      renderApp();
    })
  );

  main.querySelector('#ios-loadout-save')?.addEventListener('click', () => {
    const ck = state.pushedView?.charKey;
    if (!ck || isReadOnly()) return;
    const ow = (account.characters || []).find((c) => c.key === ck);
    const liveW = (account.weapons || []).find((x) => x.location === ck) || ow?.equippedWeapon || null;
    const acctA = (account.artifacts || []).filter((a) => a.location === ck);
    const liveA = acctA.length ? acctA : (ow?.equippedArtifacts || []);
    const existing = getCharLoadouts(account, ck);
    const defaultName = `Loadout ${existing.length + 1}`;
    const charName = getCharacterMeta(ck).name;
    const gearTxt = liveW
      ? `equipped weapon and ${liveA.length} artifact${liveA.length === 1 ? '' : 's'}`
      : `${liveA.length} equipped artifact${liveA.length === 1 ? '' : 's'}`;
    openSheet({
      title: `Save ${charName} Build`,
      html: `
        <p class="text-muted" style="margin:0;font-size:13.5px;">Save ${esc(charName)}'s ${gearTxt} as a loadout so you can track where each piece goes after future swaps.</p>
        <label class="ios-field">
          <span class="ios-field-label">Loadout Name</span>
          <input id="ios-ld-name" class="ios-input" type="text" maxlength="36" value="${esc(defaultName)}" />
        </label>
        <button type="button" id="ios-ld-confirm" class="ios-btn ios-btn-primary">Save Loadout</button>
      `,
      onMount: (body) => {
        body.querySelector('#ios-ld-confirm')?.addEventListener('click', async () => {
          const name = (body.querySelector('#ios-ld-name')?.value || '').trim() || defaultName;
          try {
            const kit = getCharacterKit(ck);
            const ws = liveW ? getWeaponStats(liveW.key) : null;
            const combat = ow ? computeCharacterCombatStats(ow, liveW, liveA, kit, ws) : null;
            const snap = createLoadoutSnapshot({ name, weapon: liveW, artifacts: liveA, combat });
            const nextWallet = upsertCharLoadout(account, ck, snap);
            state.selectedLoadoutByChar[ck] = snap.id;
            closeSheet();
            await persistMobileWallet(nextWallet, `Saved "${snap.name}"`);
          } catch (err) {
            showToast(err.message, { isError: true });
          }
        });
      }
    });
  });

  main.querySelector('#ios-loadout-manage')?.addEventListener('click', () => {
    const ck = state.pushedView?.charKey;
    const selId = state.selectedLoadoutByChar[ck];
    const activeL = selId ? getCharLoadouts(account, ck).find((l) => l.id === selId) : null;
    if (!ck || !activeL || isReadOnly()) return;
    openSheet({
      title: activeL.name,
      html: `
        <label class="ios-field">
          <span class="ios-field-label">Rename Loadout</span>
          <input id="ios-ld-rename-inp" class="ios-input" type="text" maxlength="36" value="${esc(activeL.name)}" />
        </label>
        <button type="button" id="ios-ld-rename-go" class="ios-btn ios-btn-primary">Save Name</button>
        <button type="button" id="ios-ld-update-go" class="ios-btn ios-btn-secondary">Update to Current Live Build</button>
        <button type="button" id="ios-ld-del-go" class="ios-btn ios-btn-danger">Delete Loadout</button>
      `,
      onMount: (body) => {
        body.querySelector('#ios-ld-rename-go')?.addEventListener('click', async () => {
          const nextName = (body.querySelector('#ios-ld-rename-inp')?.value || '').trim();
          if (!nextName) return;
          const nextWallet = renameCharLoadout(account, ck, activeL.id, nextName);
          closeSheet();
          await persistMobileWallet(nextWallet, `Renamed to "${nextName}"`);
        });
        body.querySelector('#ios-ld-update-go')?.addEventListener('click', async () => {
          const ow = (account.characters || []).find((c) => c.key === ck);
          const liveW = (account.weapons || []).find((x) => x.location === ck) || ow?.equippedWeapon || null;
          const acctA = (account.artifacts || []).filter((a) => a.location === ck);
          const liveA = acctA.length ? acctA : (ow?.equippedArtifacts || []);
          const kit = getCharacterKit(ck);
          const ws = liveW ? getWeaponStats(liveW.key) : null;
          const combat = ow ? computeCharacterCombatStats(ow, liveW, liveA, kit, ws) : null;
          const snap = createLoadoutSnapshot({ id: activeL.id, name: activeL.name, weapon: liveW, artifacts: liveA, combat });
          const nextWallet = upsertCharLoadout(account, ck, snap);
          closeSheet();
          await persistMobileWallet(nextWallet, `Updated "${snap.name}"`);
        });
        body.querySelector('#ios-ld-del-go')?.addEventListener('click', async () => {
          const nextWallet = deleteCharLoadout(account, ck, activeL.id);
          delete state.selectedLoadoutByChar[ck];
          closeSheet();
          await persistMobileWallet(nextWallet, `Deleted "${activeL.name}"`);
        });
      }
    });
  });

  // Armory events (isolated search results update — keeps iOS keyboard open!)
  main.querySelectorAll('[data-aown]').forEach((b) => b.addEventListener('click', () => { state.armoryOwnership = b.dataset.aown; renderApp(); }));
  const debArmorySearch = debounce(() => {
    const resEl = document.getElementById('ios-armory-results');
    const cntEl = document.getElementById('ios-armory-count');
    if (!resEl) return;
    const nextList = getFilteredArmory(account);
    resEl.innerHTML = renderArmoryListHtml(nextList);
    if (cntEl) cntEl.textContent = String(nextList.length);
    bindArmoryOpeners(resEl, nextList);
  }, 110);
  main.querySelector('#ios-armory-search')?.addEventListener('input', (e) => { state.armorySearch = e.target.value; debArmorySearch(); });
  main.querySelector('#ios-armory-filter-btn')?.addEventListener('click', () => {
    openSheet({
      title: 'Filter Armory',
      html: `
        <div><div class="ios-field-label" style="margin-bottom:8px;">Custody</div><div class="ios-pill-wrap">${[['all', 'All'], ['issued', 'Equipped'], ['vault', 'In Vault']].map(([v, l]) => `<button type="button" class="ios-pill ${state.armoryCustody === v ? 'active' : ''}" data-af-c="${v}">${l}</button>`).join('')}</div></div>
        <div><div class="ios-field-label" style="margin-bottom:8px;">Rarity</div><div class="ios-pill-wrap">${['All', '5', '4', '3'].map((r) => `<button type="button" class="ios-pill ${state.armoryRarity === r ? 'active' : ''}" data-af-r="${r}">${r === 'All' ? 'All' : `${r}★`}</button>`).join('')}</div></div>
        <div><div class="ios-field-label" style="margin-bottom:8px;">Weapon Type</div><div class="ios-pill-wrap">${['All', 'Sword', 'Claymore', 'Polearm', 'Bow', 'Catalyst'].map((t) => `<button type="button" class="ios-pill ${state.armoryType === t ? 'active' : ''}" data-af-t="${t}">${t}</button>`).join('')}</div></div>
        <div><div class="ios-field-label" style="margin-bottom:8px;">Layout</div><div class="ios-segmented"><button type="button" class="ios-seg-btn ${state.armoryLayout === 'list' ? 'active' : ''}" data-af-l="list">List</button><button type="button" class="ios-seg-btn ${state.armoryLayout === 'grid' ? 'active' : ''}" data-af-l="grid">2-Col Grid</button></div></div>
        <button type="button" class="ios-btn ios-btn-secondary" id="ios-af-reset">Reset Filters</button>
      `,
      onMount: (body) => {
        body.querySelectorAll('[data-af-c]').forEach((b) => b.addEventListener('click', () => { state.armoryCustody = b.dataset.afC; closeSheet(); renderApp(); }));
        body.querySelectorAll('[data-af-r]').forEach((b) => b.addEventListener('click', () => { state.armoryRarity = b.dataset.afR; closeSheet(); renderApp(); }));
        body.querySelectorAll('[data-af-t]').forEach((b) => b.addEventListener('click', () => { state.armoryType = b.dataset.afT; closeSheet(); renderApp(); }));
        body.querySelectorAll('[data-af-l]').forEach((b) => b.addEventListener('click', () => {
          state.armoryLayout = b.dataset.afL;
          try { localStorage.setItem('aaru_mobile_armory_mode', state.armoryLayout); } catch { /* ignore */ }
          closeSheet();
          renderApp();
        }));
        body.querySelector('#ios-af-reset')?.addEventListener('click', () => { state.armoryCustody = 'all'; state.armoryRarity = 'All'; state.armoryType = 'All'; closeSheet(); renderApp(); });
      }
    });
  });

  if (state.activeTab === 'armory' && !isDetail) {
    bindArmoryOpeners(main, getFilteredArmory(account));
  }

  // Vault events (isolated search results update — keeps iOS keyboard open!)
  const debVaultSearch = debounce(() => {
    const resEl = document.getElementById('ios-vault-results');
    if (!resEl) return;
    resEl.innerHTML = renderVaultListHtml(getFilteredVault(account));
    bindMatOpeners(resEl);
  }, 110);
  main.querySelector('#ios-vault-search')?.addEventListener('input', (e) => { state.vaultSearch = e.target.value; debVaultSearch(); });
  main.querySelector('#ios-vault-filter-btn')?.addEventListener('click', () => {
    const cats = ['All', 'Deficit', 'Talent Books', 'Weapon Mats', 'Boss Drops', 'Weekly Boss', 'Local Specialties', 'Enemy Drops', 'Gems'];
    openSheet({
      title: 'Vault Category',
      html: `<div class="ios-pill-wrap">${cats.map((c) => `<button type="button" class="ios-pill ${state.vaultCategory === c ? 'active' : ''}" data-vf-c="${esc(c)}">${esc(c)}</button>`).join('')}</div>`,
      onMount: (body) => {
        body.querySelectorAll('[data-vf-c]').forEach((b) => b.addEventListener('click', () => { state.vaultCategory = b.dataset.vfC; closeSheet(); renderApp(); }));
      }
    });
  });
}

function renderInviteRegisterScreen(inviteToken) {
  const root = document.getElementById('ios-app');
  if (!root) return;
  shellMounted = false;
  root.hidden = false;
  const USERNAME_RE = /^[a-z0-9_]{3,20}$/;
  const stripInvite = () => {
    const url = new URL(window.location.href);
    if (url.searchParams.has('invite')) {
      url.searchParams.delete('invite');
      window.history.replaceState({}, '', url.pathname + url.search + url.hash);
    }
  };
  root.innerHTML = `
    <main class="ios-auth-screen">
      <section class="ios-auth-card">
        <div class="ios-auth-brand">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
            <circle cx="12" cy="12" r="9.5" opacity="0.5"/>
            <polygon points="12 3 20 12 12 21 4 12"/>
            <circle cx="12" cy="12" r="2" fill="currentColor"/>
          </svg>
          <span>AARUDB</span>
        </div>
        <h1 class="ios-auth-title">Create your archive</h1>
        <p class="text-muted" style="margin:0;font-size:14px;">You've been invited to AaruDB. Choose your username and password to get started.</p>
        <form id="ios-reg-form" style="display:flex;flex-direction:column;gap:12px;">
          <label class="ios-field">
            <span class="ios-field-label">Username</span>
            <input id="ios-reg-user" class="ios-input" type="text" autocomplete="username" placeholder="e.g. traveler_01" required />
            <small id="ios-reg-hint" class="num text-muted" style="font-size:11.5px;">3–20 chars: lowercase letters, numbers, or underscores</small>
          </label>
          <label class="ios-field">
            <span class="ios-field-label">Display Name</span>
            <input id="ios-reg-display" class="ios-input" type="text" autocomplete="name" placeholder="How your name appears" required />
          </label>
          <label class="ios-field">
            <span class="ios-field-label">Password</span>
            <input id="ios-reg-pass" class="ios-input" type="password" autocomplete="new-password" placeholder="At least 6 characters" required />
          </label>
          <label class="ios-field">
            <span class="ios-field-label">Confirm Password</span>
            <input id="ios-reg-confirm" class="ios-input" type="password" autocomplete="new-password" placeholder="Repeat password" required />
          </label>
          <div id="ios-reg-err" class="text-coral" style="font-size:13px;min-height:18px;" role="alert"></div>
          <button type="submit" id="ios-reg-btn" class="ios-btn ios-btn-primary">Create Account</button>
          <button type="button" id="ios-reg-cancel" class="ios-btn ios-btn-secondary">Back to Sign In</button>
        </form>
      </section>
    </main>
  `;
  const userInp = document.getElementById('ios-reg-user');
  const hintEl = document.getElementById('ios-reg-hint');
  userInp?.addEventListener('input', () => {
    const val = userInp.value.trim().toLowerCase();
    if (!hintEl) return;
    if (!val) {
      hintEl.textContent = '3–20 chars: lowercase letters, numbers, or underscores';
      hintEl.className = 'num text-muted';
    } else if (USERNAME_RE.test(val)) {
      hintEl.textContent = `Valid username: ${val}`;
      hintEl.className = 'num text-mint';
    } else {
      hintEl.textContent = 'Use 3–20 lowercase letters, numbers, or _ only';
      hintEl.className = 'num text-coral';
    }
  });
  document.getElementById('ios-reg-cancel')?.addEventListener('click', () => {
    stripInvite();
    renderAuthScreen();
  });
  document.getElementById('ios-reg-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('ios-reg-err');
    const btn = document.getElementById('ios-reg-btn');
    errEl.textContent = '';
    const username = (userInp?.value || '').trim().toLowerCase();
    const displayName = (document.getElementById('ios-reg-display')?.value || '').trim();
    const password = document.getElementById('ios-reg-pass')?.value || '';
    const confirmPassword = document.getElementById('ios-reg-confirm')?.value || '';
    if (!USERNAME_RE.test(username)) {
      errEl.textContent = 'Username must be 3–20 lowercase letters, numbers, or underscores.';
      return;
    }
    if (!displayName) {
      errEl.textContent = 'Display Name is required.';
      return;
    }
    if (password.length < 6) {
      errEl.textContent = 'Password must be at least 6 characters.';
      return;
    }
    if (password !== confirmPassword) {
      errEl.textContent = 'Passwords do not match.';
      return;
    }
    btn.disabled = true;
    btn.textContent = 'Creating Account...';
    try {
      const res = await registerWithInvite({ token: inviteToken, username, displayName, password, confirmPassword });
      const userKey = res.account?.user || res.user || username;
      try {
        localStorage.setItem(SESSION_KEY, JSON.stringify({ user: userKey }));
        sessionStorage.setItem(SESSION_KEY, JSON.stringify({ user: userKey }));
      } catch { /* ignore */ }
      stripInvite();
      applySessionData(res, true);
      showToast(`Welcome to AaruDB, ${displayName}!`);
    } catch (err) {
      errEl.textContent = err?.message || 'Registration failed.';
    } finally {
      btn.disabled = false;
      btn.textContent = 'Create Account';
    }
  });
}

/* ---------- Bootstrap ---------- */
async function bootstrapMobile() {
  // Hide desktop shell containers cleanly
  const protoLogin = document.getElementById('proto-login');
  const protoShell = document.getElementById('proto-shell');
  if (protoLogin) protoLogin.hidden = true;
  if (protoShell) protoShell.hidden = true;

  await loadCatalog();

  const params = new URLSearchParams(window.location.search);
  const inviteToken = (params.get('invite') || '').trim();
  if (inviteToken) {
    try {
      const check = await validateInviteToken(inviteToken);
      if (!check?.ok) throw new Error(check?.error || 'Invite link is invalid or expired.');
      renderInviteRegisterScreen(inviteToken);
      return;
    } catch (err) {
      const url = new URL(window.location.href);
      url.searchParams.delete('invite');
      window.history.replaceState({}, '', url.pathname + url.search + url.hash);
      renderAuthScreen('', err?.message || 'Invite link is invalid or expired.');
      showToast(err?.message || 'Invite link is invalid or expired.', { isError: true });
      return;
    }
  }
  try {
    const saved = localStorage.getItem(SESSION_KEY) || sessionStorage.getItem(SESSION_KEY);
    if (saved) {
      const { user } = JSON.parse(saved);
      if (user) {
        const cached = getCachedAccountSession(user);
        if (cached) {
          applySessionData(cached, true);
          if (!isOfflineMode()) {
            restoreAccountSession(user)
              .then((fresh) => { if (state.sessionUser === user && fresh?.account) applySessionData(fresh, true); })
              .catch((err) => {
                if (isSessionExpiredError(err)) handleSessionExpired('Your session expired. Please sign in again.');
              });
          }
          return;
        }
        const fresh = await restoreAccountSession(user);
        applySessionData(fresh, true);
        return;
      }
    }
  } catch {
    try { localStorage.removeItem(SESSION_KEY); sessionStorage.removeItem(SESSION_KEY); } catch { /* ignore */ }
  }

  if (params.get('preview') === '1') {
    state.isPreviewDemo = true;
    applySessionData({ account: cloneMockAccount('luna'), visibleUsers: Object.keys(MOCK_ACCOUNTS) }, true);
    return;
  }

  renderAuthScreen();
}

bootstrapMobile();
