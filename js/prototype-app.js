import {
  animateDossierHero,
  animatePrefarmEntrance,
  animateTeamsEntrance,
  animateTodayEntrance,
  pulseReminderChip,
  pulseStepperValue
} from './motion.js?v=20261127p105';
import { renderAssetIcon, renderGachaSplash, renderWeaponSplash } from './assets.js?v=20261127p120';
import {
  ensureCharacterKitAndStats,
  ensureCharacterMaterials,
  ensureWeaponStats,
  getAllCharacterKeys,
  getAllStaticKitProfiles,
  getAllWeaponKeys,
  getArtifactIcon,
  getArtifactSetMeta,
  getCatalogStatus,
  getCharacterKit,
  getCharacterMeta,
  getDomainScheduleForDay,
  getEnemiesIndex,
  getGaugeTable,
  getMaterialDetails,
  getMaterialMeta,
  getStaticKitProfile,
  getStaticSetVectors,
  getWeaponMeta,
  getWeaponsIndex,
  getWeaponStats,
  loadCatalog,
  normalizeAssetKey,
  refreshLiveCatalog
} from './catalog.js?v=20261127p113';
import {
  calcCoinPurse,
  calcEffectiveHerosWit,
  calcMoraStrategy,
  calcPullQueueWaterfall,
  calcResinAllocationSummary,
  calcSpareReserves,
  calcTargetReadinessPct,
  calcTargetTelemetry,
  calcWishGoalProjection,
  calculatePrioritySharedPool,
  calculateTwoPassMilestonePlan,
  calculateWaterfallPrefarm,
  DEFAULT_WISH_GOAL,
  detectTeamWeaponConflicts,
  getPatchCalendarInfo,
  PULL_PHASE_OPTIONS,
  getServerResetInfo,
  SERVER_REGIONS,
  sortAndLabelPrefarmQueue
} from './calculations.js?v=20261203p153';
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
  upsertRosterRow,
  validateInviteToken
} from './api.js?v=20261128p134';
import { computeCharacterCombatStats, evaluateErComfort } from './build-science.js?v=20261127p114';
import {
  MAX_LOADOUTS_PER_CHAR,
  createLoadoutSnapshot,
  deleteCharLoadout,
  getCharLoadouts,
  renameCharLoadout,
  resolveLoadoutProvenance,
  upsertCharLoadout
} from './artifact-loadouts.js?v=20261202p145';
import { extractKitScaling } from './science/kit-taxonomy.js';
import { computeSubstatWeights } from './science/stat-math.js';
import {
  DEPLOYMENT_MODES,
  SCENARIO_MODES,
  applySandboxContext,
  analyzeTeamTradeoffs,
  evaluateTeamConditions,
  modulateContextWithEquippedTotals,
  rankArtifactDomainEfficiency,
  rankArtifactSetsByVector,
  rankPartnersAndSubstitutes,
  rankWeaponsByVector
} from './science/context-engine.js?v=20261202p149';
import { commitGoodImport, computeGoodImportDiff, validateGoodV3 } from './good-importer.js?v=20261128hotfix2';
import {
  clearFolderConfig,
  clearFolderHandle,
  evaluateAccountRosterMatch,
  formatRelativeScanAge,
  getFolderConfig,
  isExportFolderSupported,
  loadFolderHandle,
  pickAndLinkExportFolder,
  scanLinkedFolder,
  setFolderConfig
} from './export-folder-sync.js?v=20261202p150';
import { cloneMockAccount, MOCK_ACCOUNTS } from './mock-data.js';

const SESSION_KEY = 'genshin_sheet_session_v1';
const VIEW_TITLES = {
  hud: 'Today',
  prefarm: 'Prefarm Queue',
  roster: 'Characters',
  armory: 'Armory',
  teams: 'Teams Lab',
  vault: 'Vault'
};

const state = {
  sessionUser: null,
  ownAccount: null,
  partnerAccount: null,
  partnerUser: null,
  viewingPartner: false,
  visibleUsers: [],
  activeTab: 'hud',
  serverId: 'NA',
  focusedTargetId: null,
  hudDomainCycle: null,
  hudShowAllBottlenecks: false,
  prefarmExpandedId: null,
  prefarmDomainScope: 'queue',
  rosterSearch: '',
  rosterElement: 'All',
  rosterOwnership: 'owned',
  inspectedCharKey: null,
  dossierTab: 'loadout',
  kitSectionFilter: 'talents',
  kitTextMode: 'razor',
  buildLensByChar: {},
  selectedLoadoutByChar: {},
  activeModeByChar: {},
  priorityDialByChar: {},
  withFurinaByChar: {},
  deploymentMode: 'abyss',
  scenarioMode: 'st',
  lastDossierSnap: null,
  synergyAnchorKey: null,
  synergyTeamSlots: ['', '', ''],
  selectedEnemyId: '',
  armoryOwnership: 'owned',
  armoryCustody: 'all',
  armoryFilter: 'All',
  armorySearch: '',
  armoryView: localStorage.getItem('aaru_armory_view') || 'sheet',
  vaultCategory: 'All',
  vaultSearch: '',
  vaultSortKey: 'needed',
  vaultSortDir: 'desc',
  pendingGoodImport: null,
  isPreviewDemo: false,
  prefarmSubTab: 'queue',
  prefarmAddOpen: false,
  prefarmSaveTimer: null
};

function debounce(fn, ms = 110) {
  let timer = 0;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), ms);
  };
}

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatCompact(n) {
  const num = Number(n || 0);
  const abs = Math.abs(num);
  if (abs >= 1_000_000) return `${(num / 1_000_000).toFixed(2)}M`;
  if (abs >= 1_000) return `${(num / 1_000).toFixed(1)}k`;
  return num.toLocaleString();
}

const STAT_LABELS = {
  hp: 'HP', hp_: 'HP%', atk: 'ATK', atk_: 'ATK%', def: 'DEF', def_: 'DEF%',
  eleMas: 'EM', enerRech_: 'ER%', critRate_: 'CRIT Rate', critDMG_: 'CRIT DMG',
  heal_: 'Healing%', pyro_dmg_: 'Pyro DMG%', hydro_dmg_: 'Hydro DMG%',
  electro_dmg_: 'Electro DMG%', cryo_dmg_: 'Cryo DMG%', anemo_dmg_: 'Anemo DMG%',
  geo_dmg_: 'Geo DMG%', dendro_dmg_: 'Dendro DMG%', physical_dmg_: 'Physical DMG%'
};

function formatStatKey(key) {
  return STAT_LABELS[key] || String(key || '').replace(/_/g, ' ');
}

function splitPascalSet(setKey) {
  return String(setKey || '')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1 $2');
}

function formatShortStatKey(statKey) {
  const full = formatStatKey(statKey);
  const map = {
    'CRIT DMG%': 'CDMG',
    'CRIT DMG': 'CDMG',
    'CRIT Rate%': 'CR',
    'CRIT Rate': 'CR',
    'Energy Recharge%': 'ER%',
    'Energy Recharge': 'ER%',
    'Elemental Mastery': 'EM',
    'Healing Bonus%': 'HB%',
    'Healing Bonus': 'HB%',
    'Anemo DMG%': 'Anemo',
    'Pyro DMG%': 'Pyro',
    'Hydro DMG%': 'Hydro',
    'Electro DMG%': 'Electro',
    'Cryo DMG%': 'Cryo',
    'Geo DMG%': 'Geo',
    'Dendro DMG%': 'Dendro',
    'Physical DMG%': 'Phys'
  };
  return map[full] || full;
}

function extractThresholdTarget(kitAnalysis, kitData, erReport) {
  const caps = Array.isArray(kitAnalysis?.statCaps) ? kitAnalysis.statCaps : [];
  const capStatMap = { maxHp: 'hp_', totalAtk: 'atk_', totalDef: 'def_', em: 'eleMas', er: 'enerRech_' };
  for (const cap of caps) {
    if (cap && typeof cap === 'object' && cap.statKey && Number(cap.capValue) > 0) {
      return { statKey: capStatMap[cap.statKey] || cap.statKey, targetValue: Number(cap.capValue) };
    }
    const text = String(cap?.label || cap?.text || cap || '');
    const m = text.match(/([\d,]+)\s*%?\s*(HP|ATK|DEF|EM|Elemental\s*Mastery|ER|Energy\s*Recharge)/i);
    if (m) {
      const val = Number(m[1].replace(/,/g, ''));
      const raw = m[2].toLowerCase();
      const statKey = raw.includes('hp') ? 'hp_' : raw.includes('def') ? 'def_' : raw.includes('atk') ? 'atk_' : raw.includes('mastery') || raw === 'em' ? 'eleMas' : 'enerRech_';
      if (val > 0) return { statKey, targetValue: val };
    }
  }
  const passiveText = (kitData?.passives || []).map((p) => p?.description || '').join(' ');
  const pm = passiveText.match(/max(?:imum)?[^.]{0,50}?([\d,]{3,6})\s*(Max\s*HP|HP|ATK|DEF|Elemental\s*Mastery|EM)/i);
  if (pm) {
    const val = Number(pm[1].replace(/,/g, ''));
    const raw = pm[2].toLowerCase();
    const statKey = raw.includes('hp') ? 'hp_' : raw.includes('def') ? 'def_' : raw.includes('atk') ? 'atk_' : 'eleMas';
    if (val > 0) return { statKey, targetValue: val };
  }
  if (erReport?.baseReq && erReport.baseReq > 105) {
    return { statKey: 'enerRech_', targetValue: erReport.baseReq };
  }
  return null;
}

function getCurrentStatForKey(combat, statKey) {
  if (!combat) return 0;
  if (statKey === 'hp_' || statKey === 'hp') return Number(combat.maxHp || 0);
  if (statKey === 'atk_' || statKey === 'atk') return Number(combat.totalAtk || 0);
  if (statKey === 'def_' || statKey === 'def') return Number(combat.totalDef || 0);
  if (statKey === 'eleMas') return Number(combat.em || 0);
  if (statKey === 'enerRech_') return Number(combat.er || 100);
  return 0;
}

function deriveSubstatRelevanceMap(char, kitAnalysis, weapon, artifacts, erReport, combat = null, kitData = null) {
  const weights = computeSubstatWeights(kitAnalysis, weapon?.key || '', artifacts || [], erReport?.cadence || null);
  const threshold = extractThresholdTarget(kitAnalysis, kitData, erReport);
  if (threshold) {
    const currentVal = getCurrentStatForKey(combat, threshold.statKey);
    if (currentVal < threshold.targetValue) {
      weights[threshold.statKey] = Math.max(weights[threshold.statKey] || 0, 1.0);
      const flatMap = { hp_: 'hp', atk_: 'atk', def_: 'def' };
      if (flatMap[threshold.statKey]) {
        weights[flatMap[threshold.statKey]] = Math.max(weights[flatMap[threshold.statKey]] || 0, 0.5);
      }
    }
  }
  return weights;
}

function classifySubstatRelevance(sub, weights) {
  const key = sub?.key || '';
  const val = Number(sub?.value || 0);
  const w = Number(weights?.[key] ?? 0);
  let tier = 'muted';
  if (w >= 0.9) tier = 'high';
  else if (w >= 0.45) tier = 'medium';
  else if (w > 0) tier = 'low';

  const isStandout =
    tier === 'high' &&
    ((key === 'critRate_' && val >= 10) ||
      (key === 'critDMG_' && val >= 20) ||
      ((key === 'hp_' || key === 'atk_' || key === 'def_' || key === 'enerRech_') && val >= 15) ||
      (key === 'eleMas' && val >= 60));

  return { tier, weight: w, isStandout };
}

const SUBSTAT_ROLL_AVG = {
  critRate_: 3.3,
  critDMG_: 6.6,
  hp_: 4.95,
  atk_: 4.95,
  def_: 6.2,
  enerRech_: 5.5,
  eleMas: 19.8,
  hp: 254,
  atk: 16.5,
  def: 19.7
};

const SUBSTAT_ROLL_MAX = {
  critRate_: 3.89,
  critDMG_: 7.77,
  hp_: 5.83,
  atk_: 5.83,
  def_: 7.29,
  enerRech_: 6.48,
  eleMas: 23.31,
  hp: 298.75,
  atk: 19.45,
  def: 23.15
};

function estimateSubstatRolls(key, val) {
  const v = Number(val || 0);
  const avg = SUBSTAT_ROLL_AVG[key] || 5;
  const max = SUBSTAT_ROLL_MAX[key] || avg * 1.18;
  return {
    rolls: Math.max(1, Math.min(6, Math.round(v / avg))),
    maxEq: v / max
  };
}

function scoreEquippedArtifactPiece(art, weights, charMeta, zeroEnergy) {
  let cv = 0;
  let rvSum = 0;
  for (const s of art?.substats || []) {
    const v = Number(s.value || 0);
    if (s.key === 'critRate_') cv += v * 2;
    else if (s.key === 'critDMG_') cv += v;
    const w = Number(weights?.[s.key] ?? 0);
    if (w >= 0.45) {
      const { maxEq } = estimateSubstatRolls(s.key, v);
      rvSum += maxEq * (w >= 0.9 ? 1 : 0.65);
    }
  }
  const rvPct = Math.round(rvSum * 100);
  let deadMainLabel = '';
  const slot = art?.slotKey;
  const mk = art?.mainStatKey || '';
  if (slot === 'sands' || slot === 'goblet' || slot === 'circlet') {
    const elKey = `${String(charMeta?.element || '').toLowerCase()}_dmg_`;
    if (mk === 'enerRech_' && zeroEnergy) {
      deadMainLabel = '0-Energy ER';
    } else if (/_dmg_$/.test(mk) && mk !== 'physical_dmg_' && elKey && mk !== elKey) {
      deadMainLabel = 'Wrong Element';
    } else if ((mk === 'def_' || mk === 'hp_' || mk === 'atk_') && Number(weights?.[mk] ?? 0) < 0.2) {
      deadMainLabel = 'Off-Kit Main';
    }
  }
  return { cv, rvPct, deadMainLabel };
}

function recordDataStamp(kind = 'edit', meta = '') {
  const userKey = state.viewingPartner ? state.partnerUser : state.sessionUser;
  if (!userKey) return;
  try {
    localStorage.setItem(
      `aaru_stamp_${kind}_${userKey}`,
      JSON.stringify({ ts: Date.now(), meta: String(meta || '') })
    );
  } catch {
    // ignore storage quota errors
  }
}

function getArchiveFreshnessInfo(account) {
  const userKey = state.viewingPartner ? state.partnerUser : state.sessionUser;
  const readStamp = (kind) => {
    if (!userKey) return null;
    try {
      const raw = localStorage.getItem(`aaru_stamp_${kind}_${userKey}`);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  };
  const goodLocal = readStamp('good');
  const editLocal = readStamp('edit');

  const parseTs = (v) => {
    if (!v) return 0;
    if (typeof v === 'number' && Number.isFinite(v)) return v > 1e12 ? v : v * 1000;
    const s = String(v).trim();
    if (!s) return 0;
    // Handle Apps Script M/D/YY short dates (e.g. "11/25/26")
    const shortM = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2})$/);
    if (shortM) {
      const d = new Date(2000 + Number(shortM[3]), Number(shortM[1]) - 1, Number(shortM[2]));
      return Number.isNaN(d.getTime()) ? 0 : d.getTime();
    }
    const ms = new Date(s).getTime();
    return Number.isNaN(ms) ? 0 : ms;
  };

  let invMaxTs = 0;
  for (const val of Object.values(account?.inventory || {})) {
    if (val && typeof val === 'object') {
      const t = parseTs(val.last_updated || val.lastUpdated || val.updatedAt);
      if (t > invMaxTs) invMaxTs = t;
    }
  }
  const backendTs = Math.max(
    parseTs(account?.wallet?.lastGoodImportAt),
    parseTs(account?.wallet?.lastManualEditAt),
    parseTs(account?.lastGoodImportAt),
    parseTs(account?.lastSync),
    parseTs(account?.last_sync),
    parseTs(account?.updatedAt),
    parseTs(account?.updated_at),
    parseTs(account?.meta?.updatedAt),
    parseTs(account?.meta?.lastSync),
    invMaxTs
  );
  let swrSyncedTs = 0;
  if (userKey && (account?.characters?.length || Object.keys(account?.inventory || {}).length)) {
    try {
      const swr = JSON.parse(localStorage.getItem(`aaru_swr_account_v1:${userKey}`) || 'null');
      swrSyncedTs = parseTs(swr?.syncedAt);
    } catch {
      // ignore
    }
  }
  const goodTs = Math.max(Number(goodLocal?.ts || 0), backendTs);
  const editTs = Math.max(Number(editLocal?.ts || 0), parseTs(account?.wallet?.lastManualEditAt));
  const latestTs = Math.max(goodTs, editTs, swrSyncedTs);
  const isManualNewer = editTs > goodTs;
  const isSwrFallback = !goodTs && !editTs && swrSyncedTs > 0;

  const fmtDate = (ms) => {
    if (!ms) return '— — —';
    const d = new Date(ms);
    const mon = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'][d.getMonth()];
    return `${mon} ${String(d.getDate()).padStart(2, '0')} ${d.getFullYear()}`;
  };

  if (!latestTs) {
    return {
      tier: 'overdue',
      topLine: 'UNSTAMPED',
      dateLine: '— — —',
      tooltip: 'No scan date recorded yet — click to import your latest GOOD v3 JSON'
    };
  }
  const ageDays = Math.max(0, Math.floor((Date.now() - latestTs) / 86400000));
  const tier = ageDays <= 7 ? 'fresh' : ageDays <= 21 ? 'aging' : 'overdue';
  const kindLabel = isSwrFallback ? 'SYNCED' : isManualNewer ? 'EDITED' : goodLocal?.meta || 'GOOD v3';
  const topLine =
    tier === 'fresh'
      ? `${kindLabel.toUpperCase()} · ${ageDays === 0 ? 'TODAY' : `${ageDays}D AGO`}`
      : tier === 'aging'
        ? `STALE · ${ageDays}D AGO`
        : `OVERDUE · ${ageDays}D AGO`;
  const editHint = editTs && goodTs ? ` · Last manual edit: ${fmtDate(editTs)}` : '';
  return {
    tier,
    topLine,
    dateLine: fmtDate(latestTs),
    tooltip: isSwrFallback
      ? `Synced from cloud on ${fmtDate(latestTs)}. Click to import a GOOD v3 JSON and stamp its exact scan date.`
      : `Last data update: ${fmtDate(latestTs)} (${ageDays === 0 ? 'today' : `${ageDays}d ago`})${editHint}. Click to import a fresh GOOD v3 JSON.`
  };
}

function renderArchiveFreshnessStampHtml(account, readOnly = false) {
  const info = getArchiveFreshnessInfo(account);
  const tag = readOnly ? 'div' : 'button type="button" data-p-open-import="true"';
  const closeTag = readOnly ? 'div' : 'button';
  return `
    <${tag} class="p-ink-stamp is-${info.tier}" title="${esc(info.tooltip)}">
      <span class="p-ink-stamp-top mono">${esc(info.topLine)}</span>
      <span class="p-ink-stamp-date mono">${esc(info.dateLine)}</span>
    </${closeTag}>`;
}

function renderMiniRuler({ index, label, valueText, curPct, targetPct, isOk, ticks, zeroStamp }) {
  if (zeroStamp) {
    return `
      <div class="p-cal-cell is-zero">
        <div class="p-er-ruler-head">
          <span class="p-er-ruler-label"><b class="mono">${index}</b> ${esc(label)}</span>
          <span class="p-stamp p-stamp-mint mono">${esc(zeroStamp)}</span>
        </div>
      </div>`;
  }
  return `
    <div class="p-cal-cell ${isOk ? 'is-ok' : 'is-short'}">
      <div class="p-er-ruler-head">
        <span class="p-er-ruler-label"><b class="mono">${index}</b> ${esc(label)}</span>
        <span class="mono p-er-ruler-readout ${isOk ? 'text-mint' : 'text-amber'}">${esc(valueText)}</span>
      </div>
      <div class="p-er-track">
        <div class="p-er-fill" style="width:${curPct.toFixed(1)}%"></div>
        ${targetPct != null ? `<div class="p-er-target-needle" style="left:${targetPct.toFixed(1)}%"></div>` : ''}
        <div class="p-er-cur-marker" style="left:${curPct.toFixed(1)}%"></div>
        ${ticks.map((t) => `<span class="p-er-tick" style="left:${t.pct.toFixed(1)}%"><i></i><em class="mono">${esc(t.label)}</em></span>`).join('')}
      </div>
    </div>`;
}

function renderBuildCalibrationStripHtml({ combat, primaryStat, statCapVal, substatWeights, effectiveErReq, zeroEnergy, modeLabel }) {
  const clamp = (v) => Math.max(0, Math.min(100, v));

  // 01. Primary Benchmark: Cap Stat (HP/DEF/EM) if kit has a real ceiling, else CRIT Rate (for CRIT kits), else Primary Stat
  const critWeight = Number(substatWeights?.critRate_ ?? 0);
  let gauge1;
  if (statCapVal && statCapVal > 0 && ['HP', 'DEF', 'EM'].includes(primaryStat)) {
    const curVal = primaryStat === 'HP' ? (combat?.maxHp || 0) : primaryStat === 'DEF' ? (combat?.totalDef || 0) : (combat?.em || 0);
    const maxScale = Math.ceil((Math.max(curVal, statCapVal) * 1.15) / (primaryStat === 'EM' ? 200 : 5000)) * (primaryStat === 'EM' ? 200 : 5000);
    const fmt = (n) => (primaryStat === 'EM' ? String(Math.round(n)) : `${Math.round(n / 1000)}k`);
    const mid = maxScale / 2;
    gauge1 = renderMiniRuler({
      index: '01',
      label: `${primaryStat} CAP`,
      valueText: `${Math.round(curVal).toLocaleString()} / ${Math.round(statCapVal).toLocaleString()}`,
      curPct: clamp((curVal / maxScale) * 100),
      targetPct: clamp((statCapVal / maxScale) * 100),
      isOk: curVal >= statCapVal * 0.95,
      ticks: [
        { pct: 0, label: '0' },
        { pct: 50, label: fmt(mid) },
        { pct: 100, label: fmt(maxScale) }
      ]
    });
  } else if (critWeight >= 0.7) {
    const cr = Number(combat?.critRate || 5);
    const cd = Number(combat?.critDmg || 50);
    const targetCr = 75;
    const ratio = cr > 0 ? (cd / cr).toFixed(1) : '—';
    gauge1 = renderMiniRuler({
      index: '01',
      label: `CRIT · 1:${ratio}`,
      valueText: `${cr.toFixed(1)}% / ${targetCr}% CR`,
      curPct: clamp(cr),
      targetPct: targetCr,
      isOk: cr >= 68,
      ticks: [
        { pct: 0, label: '0' },
        { pct: 50, label: '50' },
        { pct: 75, label: '75' },
        { pct: 100, label: '100' }
      ]
    });
  } else {
    const key = primaryStat === 'HP' ? 'HP' : primaryStat === 'DEF' ? 'DEF' : primaryStat === 'EM' ? 'EM' : 'ATK';
    const curVal = key === 'HP' ? (combat?.maxHp || 0) : key === 'DEF' ? (combat?.totalDef || 0) : key === 'EM' ? (combat?.em || 0) : (combat?.totalAtk || 0);
    const targetVal = key === 'HP' ? 32000 : key === 'DEF' ? 2400 : key === 'EM' ? 750 : 2000;
    const maxScale = key === 'HP' ? 50000 : key === 'DEF' ? 3600 : key === 'EM' ? 1200 : 3000;
    const fmt = (n) => (n >= 10000 ? `${Math.round(n / 1000)}k` : String(Math.round(n)));
    gauge1 = renderMiniRuler({
      index: '01',
      label: `${key} TARGET`,
      valueText: `${Math.round(curVal).toLocaleString()} / ${targetVal.toLocaleString()}`,
      curPct: clamp((curVal / maxScale) * 100),
      targetPct: clamp((targetVal / maxScale) * 100),
      isOk: curVal >= targetVal * 0.9,
      ticks: [
        { pct: 0, label: '0' },
        { pct: 50, label: fmt(maxScale / 2) },
        { pct: 100, label: fmt(maxScale) }
      ]
    });
  }

  // 02. Artifact Roll Quality (wRV%)
  const wrv = Math.round(combat?.wrvPct || 0);
  const wrvTier = wrv >= 85 ? 'ENDGAME' : wrv >= 65 ? 'SOLID' : wrv >= 45 ? 'USABLE' : 'EARLY';
  const gauge2 = renderMiniRuler({
    index: '02',
    label: `ROLL QUALITY`,
    valueText: `${wrv}% wRV · ${wrvTier}`,
    curPct: clamp(wrv),
    targetPct: 75,
    isOk: wrv >= 65,
    ticks: [
      { pct: 0, label: '0' },
      { pct: 45, label: '45' },
      { pct: 75, label: '75' },
      { pct: 100, label: '100' }
    ]
  });

  // 03. ER% Comfort
  let gauge3;
  if (zeroEnergy || !effectiveErReq) {
    gauge3 = renderMiniRuler({
      index: '03',
      label: 'ENERGY',
      zeroStamp: '0-ENERGY KIT'
    });
  } else {
    const curEr = Number(combat?.er || 100);
    const maxEr = Math.max(240, Math.ceil((Math.max(curEr, effectiveErReq) + 20) / 20) * 20);
    const span = maxEr - 100;
    const toPct = (v) => clamp(((v - 100) / span) * 100);
    const delta = Math.round(curEr - effectiveErReq);
    gauge3 = renderMiniRuler({
      index: '03',
      label: `ER% · ${String(modeLabel || 'Solo').toUpperCase()}`,
      valueText: `${curEr.toFixed(0)}% / ~${effectiveErReq}% (${delta >= 0 ? `+${delta}` : delta})`,
      curPct: toPct(curEr),
      targetPct: toPct(effectiveErReq),
      isOk: curEr >= effectiveErReq,
      ticks: [
        { pct: 0, label: '100' },
        { pct: toPct(100 + span / 2), label: String(Math.round(100 + span / 2)) },
        { pct: 100, label: String(maxEr) }
      ]
    });
  }

  return `<div class="p-calibration-strip">${gauge1}${gauge2}${gauge3}</div>`;
}

function resolvePrimaryStat(kitAnalysis, kitScaling, staticProfile = null) {
  if (staticProfile?.primaryScaler === 'atk_') return 'ATK';
  if (staticProfile?.primaryScaler === 'hp_') return 'HP';
  if (staticProfile?.primaryScaler === 'def_') return 'DEF';
  if (staticProfile?.primaryScaler === 'eleMas') return 'EM';
  if (staticProfile?.primaryScaler === 'enerRech_') return 'ER';
  const conv = kitScaling?.conversionStats || [];
  const rawPrimary = String(kitAnalysis?.primaryScaling || 'ATK').toUpperCase();
  if (kitScaling?.primaryStatKey === 'eleMas' || conv.includes('EM')) return 'EM';
  if (kitScaling?.primaryStatKey === 'hp_' || rawPrimary.startsWith('HP')) return 'HP';
  if (kitScaling?.primaryStatKey === 'def_' || rawPrimary.startsWith('DEF')) return 'DEF';
  if (kitScaling?.primaryStatKey === 'enerRech_' || rawPrimary.startsWith('ER')) return 'ER';
  return rawPrimary || 'ATK';
}

function scoreArtifactSetsForRole(char, kitAnalysis, kitScaling, kitData, roleOverride) {
  const elem = String(char?.meta?.element || 'Geo');
  const role = String(roleOverride || kitAnalysis?.roleInfo?.primaryRole || 'Quickswap Support');
  const scaling = resolvePrimaryStat(kitAnalysis, kitScaling);
  const isOffField = /off-field|sub-dps/i.test(role);
  const isSupport = /support|healer|shield|buffer|enabler/i.test(role);
  const isOnField = !isOffField && !isSupport;

  const fullText = [...(kitData?.talents || []), ...(kitData?.passives || [])].map((x) => x?.description || '').join(' ');
  const burstCost = Number(kitData?.burstCost || kitAnalysis?.burstCost || 60);
  const netEnergyDemand = kitAnalysis?.netEnergyDemand || (burstCost >= 65 ? 'high' : burstCost >= 45 ? 'moderate' : 'low');
  const scalingStat = scaling === 'HP' ? 'HP%' : scaling === 'DEF' ? 'DEF%' : scaling === 'EM' ? 'EM' : scaling === 'ER' ? 'ER%' : 'ATK%';
  const hasHpFluctuation = /consumes?\s+hp|hp\s+(?:is\s+)?(?:lost|reduced|drained|fluctuat)|loses?\s+hp/i.test(fullText);
  const hasTeamBuff = /nearby party members|all party members|party members gain|increases?[^.]{0,40}party|reduces?[^.]{0,30}res/i.test(fullText);
  const isSkillOffField = /even when[^.]{0,30}not on the field|off-field|when[^.]{0,30}leaves the field|continuously deals/i.test(fullText);
  const isShielder = /creates?\s+a\s+[^.]{0,20}shield|absorbs?\s+[^.]{0,20}dmg/i.test(fullText);
  const isHealer = /restores?\s+hp|regenerates?\s+hp|healing/i.test(fullText);
  const isNightsoul = /nightsoul/i.test(fullText);
  const isHexerei = /witch'?s\s+(?:eve\s+rite|homework)|hexerei/i.test(fullText);
  const isLunar = kitAnalysis?.reactionConverterType === 'lunar' || /moonsign\s+benediction|lunar[-\s](?:charged|bloom|crystallize|reaction)/i.test(fullText);
  const isStellarSwirl = /stellar\s+swirl/i.test(fullText);
  const isStellarConduct = /stellar[-\s]conduct/i.test(fullText);
  const isStellarGlimmer = kitAnalysis?.reactionConverterType === 'stellar' || isStellarSwirl || isStellarConduct || /stellar\s+glimmer/i.test(fullText);
  const isPlunge = /plunging\s+attack[^.]{0,60}(?:dmg|bonus|increas)|plunge\s+dmg/i.test(fullText);
  const isZeroEnergy = burstCost === 0 || /special\s+elemental\s+energy|serpent'?s\s+subtlety/i.test(fullText);
  const isBurstCentric = burstCost >= 60 || /elemental burst[^.]{0,50}(?:dmg|grant|buff|field|coordinated)/i.test(fullText);
  const burstTalent = (kitData?.talents || []).find((t) => t?.kind === 'burst');
  const hasBurstDmgShare = Boolean(
    burstTalent &&
      (Object.keys(burstTalent.multipliers || {}).some((k) => /dmg/i.test(k)) ||
        /deals?\s+(?:aoe\s+)?(?:pyro|hydro|electro|cryo|anemo|geo|dendro)\s+dmg/i.test(burstTalent.description || ''))
  );
  const lensTag = isSupport ? 'Team Support' : isOffField ? 'Personal Sub-DPS' : 'On-Field Carry';

  const candidates = [
    { set: '4pc Viridescent Venerer', note: '-40% Elemental RES shred + Swirl DMG', score: () => (elem === 'Anemo' && (isSupport || isOffField) && !isStellarSwirl ? 110 : 0) },
    { set: '4pc Deepwood Memories', note: '-30% Dendro RES shred for team', score: () => (elem === 'Dendro' && (isSupport || isOffField) ? 105 : 0) },
    { set: '4pc Scroll of the Hero of Cinder City', note: 'Nightsoul team Elemental DMG% (+40%) + Energy', score: () => (isNightsoul && (isSupport || isOffField) ? 108 : 0) },
    { set: '4pc Obsidian Codex', note: 'On-field Nightsoul +15% DMG & +40% CRIT Rate', score: () => (isNightsoul && isOnField ? 108 : 0) },
    { set: "4pc Night of the Sky's Unveiling", note: 'On-field Lunar +30% CRIT Rate & +10% Team Lunar DMG', score: () => (isLunar && isOnField ? 112 : 0) },
    { set: "4pc Silken Moon's Serenade", note: 'Team +120 EM & +10% Lunar Reaction DMG (off-field)', score: () => (isLunar && (isSupport || isOffField) ? 109 : 0) },
    { set: '4pc Aubade of Morningstar and Moon', note: 'Off-field Lunar Reaction DMG (+20% / +60%)', score: () => (isLunar && isOffField ? 111 : 0) },
    { set: '4pc Celestial Gift', note: 'Hexerei Skill: Team +20–40% Elemental DMG Bonus', score: () => (isHexerei && isSupport ? 109 : 0) },
    { set: '4pc A Day Carved From Rising Winds', note: 'Hexerei: +43% ATK & +20% CRIT Rate (works off-field)', score: () => (isHexerei && (isOffField || isOnField) ? 107 : 0) },
    { set: '4pc Heart of the Furnace', note: 'Team +50% Stellar Glimmer DMG (works off-field)', score: () => (isStellarGlimmer && (isSupport || isOffField) ? 108 : 0) },
    { set: '4pc Disenchantment in Deep Shadow', note: '+40% Stellar-Conduct DMG & +16% CRIT Rate', score: () => (isStellarConduct && (isOnField || isOffField) ? 110 : 0) },
    { set: '4pc Scarlet Proof', note: '+40% Stellar Swirl DMG & +16% CRIT Rate', score: () => (isStellarSwirl && (isOnField || isOffField) ? 106 : 0) },
    { set: '4pc Finale of the Deep Galleries', note: '0-Energy Cryo +60% NA / Burst DMG', score: () => (isZeroEnergy && elem === 'Cryo' ? 110 : 0) },
    { set: "4pc Long Night's Oath", note: 'Plunging Attack DMG stacking (up to +100%)', score: () => (isPlunge && isOnField ? 104 : 0) },
    {
      set: '4pc Noblesse Oblige',
      note: 'Team +20% ATK & +20% Burst DMG',
      score: () => {
        if (isSupport) return hasTeamBuff || isHealer || isBurstCentric ? 98 : 92;
        if (isOffField && netEnergyDemand !== 'high' && (hasTeamBuff || isBurstCentric) && scaling !== 'EM') return 88;
        if (isOffField && hasTeamBuff && scaling !== 'EM') return 72;
        return 0;
      }
    },
    {
      set: '4pc Tenacity of the Millelith',
      note: 'Team +20% ATK & +30% Shield Strength',
      score: () => {
        if ((isSupport || isOffField) && (isShielder || (scaling === 'HP' && isSkillOffField))) return 96;
        if (isSupport && scaling === 'HP') return 84;
        return 0;
      }
    },
    { set: '4pc Golden Troupe', note: 'Off-field Skill DMG (+70%)', score: () => (isOffField && scaling !== 'EM' ? (isSkillOffField ? 100 : 86) : 0) },
    {
      set: `2pc ${elem} DMG% + 2pc Noblesse Oblige`,
      note: 'Direct Burst & Elemental DMG (low/moderate ER)',
      score: () => (isOffField && hasBurstDmgShare && netEnergyDemand !== 'high' && scaling !== 'EM' ? 92 : 0)
    },
    {
      set: '4pc Emblem of Severed Fate',
      note: 'ER% conversion to Burst DMG (High ER)',
      score: () => {
        if (scaling === 'EM' || !hasBurstDmgShare) return 0;
        if (netEnergyDemand === 'high') {
          if (isOffField) return 97;
          if (isSupport && !hasTeamBuff) return 86;
          return 74;
        }
        if (netEnergyDemand === 'moderate') {
          return isOffField ? 68 : 54;
        }
        return 0;
      }
    },
    { set: '4pc Gilded Dreams', note: 'High EM & ATK% reaction scaling', score: () => (scaling === 'EM' ? 96 : 0) },
    { set: '4pc Flower of Paradise Lost', note: 'Bloom / Hyperbloom / Burgeon specialist', score: () => (scaling === 'EM' && (elem === 'Hydro' || elem === 'Electro' || elem === 'Pyro' || elem === 'Dendro') ? 88 : 0) },
    { set: '4pc Marechaussee Hunter', note: 'On-field CRIT Rate (+36%) with HP fluctuation', score: () => (isOnField && hasHpFluctuation ? 102 : 0) },
    { set: '4pc Crimson Witch of Flames', note: 'Pyro reaction & Skill DMG bonus', score: () => (isOnField && elem === 'Pyro' ? 92 : 0) },
    { set: "4pc Nymph's Dream / Heart of Depth", note: 'Hydro & Normal/Charged DMG scaling', score: () => (isOnField && elem === 'Hydro' ? 92 : 0) },
    { set: '4pc Thundering Fury', note: 'Electro reaction DMG & Skill CDR', score: () => (isOnField && elem === 'Electro' ? 92 : 0) },
    { set: '4pc Blizzard Strayer', note: 'Freeze CRIT Rate (+20–40%)', score: () => (isOnField && elem === 'Cryo' ? 92 : 0) },
    { set: '4pc Desert Pavilion Chronicle', note: 'Anemo & Normal/Plunge/Charged DMG', score: () => (isOnField && elem === 'Anemo' ? 92 : 0) },
    { set: '4pc Husk of Opulent Dreams', note: 'DEF% & Geo DMG stacking', score: () => (elem === 'Geo' && scaling === 'DEF' ? 98 : 0) },
    { set: '4pc Nighttime Whispers', note: 'Geo DMG & Crystallize ATK% scaling', score: () => (isOnField && elem === 'Geo' && scaling !== 'DEF' ? 92 : 0) }
  ];

  return candidates
    .map((c) => ({ set: c.set, note: c.note, lensTag, pts: c.score() }))
    .filter((c) => c.pts > 0)
    .sort((a, b) => b.pts - a.pts);
}

function deriveArtifactSetRecommendations(char, kitAnalysis, kitScaling = null, kitData = null) {
  const elem = String(char?.meta?.element || 'Geo');
  const activeRole = String(kitAnalysis?.roleInfo?.primaryRole || 'Quickswap Support');
  const scaling = resolvePrimaryStat(kitAnalysis, kitScaling);
  const isSupport = /support|healer|shield|buffer|enabler/i.test(activeRole);
  const scalingStat = scaling === 'HP' ? 'HP%' : scaling === 'DEF' ? 'DEF%' : scaling === 'EM' ? 'EM' : scaling === 'ER' ? 'ER%' : 'ATK%';

  const primaryRanked = scoreArtifactSetsForRole(char, kitAnalysis, kitScaling, kitData, activeRole);
  const picked = primaryRanked.slice(0, 2).map(({ set, note, lensTag }) => ({ set, note, lensTag }));

  // For multi-capable kits, surface the top alternative lens set so both playstyles remain visible
  const altLens = (kitAnalysis?.roleInfo?.buildLenses || []).find((l) => l.id && l.id !== activeRole);
  if (altLens && picked.length >= 2) {
    const altTop = scoreArtifactSetsForRole(char, kitAnalysis, kitScaling, kitData, altLens.id).find(
      (c) => c.set !== picked[0].set
    );
    if (altTop) {
      picked[1] = { set: altTop.set, note: altTop.note, lensTag: altTop.lensTag };
    }
  }

  if (!picked.length) {
    picked.push({ set: '4pc Gladiator / Wanderer', note: 'Accessible general-purpose 4pc bonus', lensTag: 'General' });
  }
  picked.push({
    set: isSupport ? `2pc ${scalingStat} + 2pc ER%` : `2pc ${elem} DMG% + 2pc ${scalingStat}`,
    note: 'Flexible high-substat mixed option',
    lensTag: 'Flexible 2pc'
  });
  return picked;
}

const ARTIFACT_SET_DOMAINS = {
  viridescentvenerer: { domain: 'Valley of Remembrance', region: 'Mondstadt' },
  noblesseoblige: { domain: 'Clear Pool and Mountain Cavern', region: 'Liyue' },
  crimsonwitchofflames: { domain: 'Hidden Palace of Zhou Formula', region: 'Liyue' },
  thunderingfury: { domain: 'Midsummer Courtyard', region: 'Mondstadt' },
  blizzardstrayer: { domain: 'Peak of Vindagnyr', region: 'Dragonspine (Mondstadt)' },
  tenacityofthemillelith: { domain: 'Ridge Watch', region: 'Liyue' },
  emblemofseveredfate: { domain: 'Momiji-Dyed Court', region: 'Inazuma' },
  huskofopulentdreams: { domain: 'Slumbering Court', region: 'Inazuma' },
  vermillionhereafter: { domain: 'The Lost Valley', region: 'The Chasm (Liyue)' },
  deepwoodmemories: { domain: 'Spire of Solitary Enlightenment', region: 'Sumeru' },
  gildeddreams: { domain: 'Spire of Solitary Enlightenment', region: 'Sumeru' },
  desertpavilionchronicle: { domain: 'City of Gold', region: 'Sumeru' },
  flowerofparadiselost: { domain: 'City of Gold', region: 'Sumeru' },
  nymphsdream: { domain: 'Molten Iron Fortress', region: 'Fontaine' },
  heartofdepth: { domain: 'Peak of Vindagnyr', region: 'Dragonspine (Mondstadt)' },
  marechausseehunter: { domain: 'Denouement of Sin', region: 'Fontaine' },
  goldentroupe: { domain: 'Denouement of Sin', region: 'Fontaine' },
  nighttimewhispersintheechoingwoods: { domain: 'Waterfall Wen', region: 'Fontaine' },
  nighttimewhispers: { domain: 'Waterfall Wen', region: 'Fontaine' },
  fragmentofharmonicwhimsy: { domain: 'Faded Theater', region: 'Fontaine' },
  unfinishedreverie: { domain: 'Faded Theater', region: 'Fontaine' },
  scrolloftheheroofcindercity: { domain: 'Sanctum of Rainbow Spirits', region: 'Natlan' },
  obsidiancodex: { domain: 'Sanctum of Rainbow Spirits', region: 'Natlan' },
  longnightsoath: { domain: 'Derelict Masonry Dock', region: 'Natlan' },
  finaleofthedeepgalleries: { domain: 'Derelict Masonry Dock', region: 'Natlan' },
  nightoftheskysunveiling: { domain: 'Frostladen Machinery', region: 'Nod-Krai' },
  silkenmoonsserenade: { domain: 'Frostladen Machinery', region: 'Nod-Krai' },
  aubadeofmorningstarandmoon: { domain: 'Moonchilds Treasures', region: 'Nod-Krai' },
  adaycarvedfromrisingwinds: { domain: 'Moonchilds Treasures', region: 'Nod-Krai' },
  celestialgift: { domain: 'Snezhnaya Domain', region: 'Snezhnaya' },
  disenchantmentindeepshadow: { domain: 'Snezhnaya Domain', region: 'Snezhnaya' },
  scarletproof: { domain: 'Snezhnaya Domain', region: 'Snezhnaya' },
  heartofthefurnace: { domain: 'Snezhnaya Domain', region: 'Snezhnaya' },
  gladiatorsfinale: { domain: 'World / Weekly Bosses & Strongbox', region: 'Teyvat' },
  wandererstroupe: { domain: 'World / Weekly Bosses & Strongbox', region: 'Teyvat' }
};

const artifactDetailCache = new Map();

function extractArtifactSetLookupName(recTitle) {
  const cleaned = String(recTitle || '')
    .split('+')[0]
    .split('/')[0]
    .replace(/^\s*(?:4pc|2pc)\s+/i, '')
    .trim();
  const aliasMap = {
    vv: 'Viridescent Venerer',
    gladiator: "Gladiator's Finale",
    wanderer: "Wanderer's Troupe",
    'nighttime whispers': 'Nighttime Whispers in the Echoing Woods'
  };
  return aliasMap[cleaned.toLowerCase()] || cleaned;
}

function matchTwoPcFamiliesForLabel(twoPcLabel, setVectors = [], accountArtifacts = []) {
  const lbl = String(twoPcLabel || '').replace(/^\s*2pc\s+/i, '').trim().toLowerCase();
  const ownedCounts = new Map();
  for (const art of accountArtifacts || []) {
    const k = normalizeAssetKey(art.setKey || art.setName || '');
    if (k) ownedCounts.set(k, (ownedCounts.get(k) || 0) + 1);
  }
  const matches = (setVectors || []).filter((s) => {
    const p = s.primitives || {};
    const two = String(s.twoPc || '').toLowerCase();
    if (/pyro\s+dmg/i.test(lbl)) return p.pyro > 0;
    if (/hydro\s+dmg/i.test(lbl)) return p.hydro > 0;
    if (/cryo\s+dmg/i.test(lbl)) return p.cryo > 0;
    if (/electro\s+dmg/i.test(lbl)) return p.electro > 0;
    if (/anemo\s+dmg/i.test(lbl)) return p.anemo > 0;
    if (/geo\s+dmg/i.test(lbl)) return p.geo > 0;
    if (/dendro\s+dmg/i.test(lbl)) return p.dendro > 0;
    if (/physical\s+dmg/i.test(lbl)) return p.phys > 0;
    if (/^hp%/i.test(lbl)) return /^hp\s*\+20%/i.test(two);
    if (/^def%/i.test(lbl)) return /^def\s*\+30%/i.test(two);
    if (/^atk%/i.test(lbl)) return /^atk\s*\+18%/i.test(two);
    if (/^em\b|elemental\s+mastery/i.test(lbl)) return /elemental\s+mastery\s*\+80/i.test(two);
    if (/^er%|energy\s+recharge/i.test(lbl)) return /energy\s+recharge\s*\+20%/i.test(two);
    if (/healing\s+bonus/i.test(lbl)) return /healing\s+bonus\s*\+15%/i.test(two);
    if (/na\/ca\s+dmg/i.test(lbl)) return /normal\s+and\s+charged\s+attack\s+dmg\s*\+15%/i.test(two);
    if (/skill\s+dmg/i.test(lbl)) return /elemental\s+skill\s+dmg\s*\+20%/i.test(two);
    if (/burst\s+dmg/i.test(lbl)) return /elemental\s+burst\s+dmg\s*\+20%/i.test(two);
    return false;
  });
  return matches
    .map((s) => ({
      ...s,
      ownedCount: ownedCounts.get(normalizeAssetKey(s.name)) || ownedCounts.get(s.lookupKey) || 0
    }))
    .sort((a, b) => b.ownedCount - a.ownedCount || a.name.localeCompare(b.name));
}

async function openArtifactSetInspector(recTitle, triggerEl = null) {
  const modal = document.getElementById('proto-artifact-modal');
  const titleEl = document.getElementById('proto-artifact-title');
  const bodyEl = document.getElementById('proto-artifact-body');
  if (!modal || !bodyEl) return;

  const rawTitle = String(recTitle || '').trim();
  const isTwoPcCombo = /^2pc\s+/i.test(rawTitle) && rawTitle.includes('+');

  if (isTwoPcCombo) {
    const halves = rawTitle
      .split('+')
      .map((h) => h.trim())
      .filter(Boolean);
    const setVectors = getStaticSetVectors() || [];
    const acctArts = getActiveAccount()?.artifacts || [];
    const columns = halves.map((halfLabel) => ({
      halfLabel,
      families: matchTwoPcFamiliesForLabel(halfLabel, setVectors, acctArts)
    }));
    const selectedByCol = columns.map((c) => c.families[0]?.lookupKey || '');
    if (columns.length >= 2 && selectedByCol[0] && selectedByCol[1] === selectedByCol[0]) {
      const alt = columns[1].families.find((f) => f.lookupKey !== selectedByCol[0]);
      if (alt) selectedByCol[1] = alt.lookupKey;
    }

    if (titleEl) titleEl.textContent = rawTitle;
    modal._openModal ? modal._openModal(triggerEl) : (modal.hidden = false);

    const renderTwoPcBody = (pulsed = false) => {
      const pickA = columns[0]?.families.find((f) => f.lookupKey === selectedByCol[0]) || columns[0]?.families[0] || null;
      const pickB = columns[1]?.families.find((f) => f.lookupKey === selectedByCol[1]) || columns[1]?.families[0] || null;
      const bothReady = Boolean(pickA && pickB && pickA.ownedCount >= 2 && pickB.ownedCount >= 2);
      const totalOwned = (pickA?.ownedCount || 0) + (pickB?.ownedCount || 0);

      bodyEl.innerHTML = `
        <p class="p-twopc-lead">Pair any <strong>2 pieces</strong> from Column A with any <strong>2 pieces</strong> from Column B (plus 1 high-CV off-piece). Click a set in each column to preview the combo.</p>
        ${
          pickA && pickB
            ? `<div class="p-twopc-combo-bar ${bothReady ? 'is-ready' : ''} ${pulsed ? 'is-pulsed' : ''}">
                 <div>
                   <div class="p-twopc-combo-pair">
                     <span>2pc ${esc(pickA.name)}</span>
                     <span class="p-twopc-combo-plus">+</span>
                     <span>2pc ${esc(pickB.name)}</span>
                   </div>
                   <div class="p-twopc-combo-meta">${esc(pickA.twoPc)} · ${esc(pickB.twoPc)}</div>
                 </div>
                 <span class="p-badge mono ${bothReady ? 'text-mint' : ''}">${bothReady ? `Ready (${totalOwned} pcs owned)` : `${totalOwned} pcs owned`}</span>
               </div>`
            : ''
        }
        <div class="p-twopc-columns">
          ${columns
            .map((col, colIdx) => {
              const countWord = col.families.length === 1 ? '1 set' : `${col.families.length} sets`;
              return `
                <section class="p-twopc-col">
                  <header class="p-twopc-col-head">
                    <span class="p-twopc-col-title">${esc(col.halfLabel)}</span>
                    <span class="p-twopc-col-count mono">${esc(countWord)}</span>
                  </header>
                  <div class="p-twopc-list">
                    ${
                      col.families.length
                        ? col.families
                            .map((f) => {
                              const fIcon = getArtifactIcon(f.name, 'flower') || f.icon || '';
                              const isSelected = f.lookupKey === selectedByCol[colIdx];
                              return `
                                <button type="button" class="p-twopc-item ${isSelected ? 'is-selected' : ''}" data-twopc-col="${colIdx}" data-twopc-key="${esc(f.lookupKey)}">
                                  <div class="p-twopc-item-left">
                                    ${fIcon ? `<img src="${esc(fIcon)}" alt="${esc(f.name)}" class="p-twopc-item-icon" />` : ''}
                                    <div class="p-twopc-item-text">
                                      <div class="p-twopc-item-name">${esc(f.name)}</div>
                                      <div class="p-twopc-item-sub">${esc(f.twoPc)} · ${esc(f.domain)} (${esc(f.region)})</div>
                                    </div>
                                  </div>
                                  <span class="p-twopc-owned mono ${f.ownedCount >= 2 ? 'has-pair' : ''}">${f.ownedCount} pcs</span>
                                </button>
                              `;
                            })
                            .join('')
                        : '<div class="muted" style="padding:12px 2px;font-size:12.5px;">No 5★ 2pc set matched.</div>'
                    }
                  </div>
                </section>
              `;
            })
            .join('')}
        </div>
      `;

      bodyEl.querySelectorAll('[data-twopc-key]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const ci = Number(btn.dataset.twopcCol);
          const nextKey = btn.dataset.twopcKey;
          if (columns.length === 2) {
            const other = ci === 0 ? 1 : 0;
            if (selectedByCol[other] === nextKey) {
              const prev = selectedByCol[ci];
              if (prev && prev !== nextKey && columns[other].families.some((f) => f.lookupKey === prev)) {
                selectedByCol[other] = prev;
              } else {
                const alt = columns[other].families.find((f) => f.lookupKey !== nextKey);
                if (alt) selectedByCol[other] = alt.lookupKey;
              }
            }
          }
          selectedByCol[ci] = nextKey;
          renderTwoPcBody(true);
        });
      });
    };

    renderTwoPcBody(false);
    return;
  }

  const setName = extractArtifactSetLookupName(recTitle);
  const norm = normalizeAssetKey(setName);
  const vecMatch = (getStaticSetVectors() || []).find((s) => normalizeAssetKey(s.name) === norm || s.lookupKey === norm.toLowerCase());
  const meta = getArtifactSetMeta(setName);
  const iconUrl = getArtifactIcon(setName, 'flower') || vecMatch?.icon || '';
  const loc = vecMatch ? { domain: vecMatch.domain, region: vecMatch.region } : ARTIFACT_SET_DOMAINS[norm] || null;

  if (titleEl) titleEl.textContent = vecMatch?.name || meta?.name || setName;
  modal._openModal ? modal._openModal(triggerEl) : (modal.hidden = false);

  let detail = artifactDetailCache.get(norm) || (vecMatch ? { twoPc: vecMatch.twoPc, fourPc: vecMatch.fourPc } : null);
  if (!detail && meta?.setId) {
    bodyEl.innerHTML = '<div class="muted">Loading artifact set bonuses...</div>';
    try {
      const json = await fetch(`https://gi.yatta.moe/api/v2/en/reliquary/${encodeURIComponent(meta.setId)}`).then((r) =>
        r.ok ? r.json() : null
      );
      const affixes = Object.values(json?.data?.affixList || {});
      detail = {
        twoPc: affixes[0] || '',
        fourPc: affixes[1] || ''
      };
      artifactDetailCache.set(norm, detail);
    } catch {
      detail = { twoPc: '', fourPc: '' };
    }
  }

  bodyEl.innerHTML = `
    <div class="p-row">
      <div class="p-row-left">
        ${iconUrl ? `<img src="${esc(iconUrl)}" alt="${esc(setName)}" class="icon-md" />` : ''}
        <div>
          <div class="p-row-title">${esc(loc ? loc.domain : 'Artifact Domain / Strongbox')}</div>
          <div class="p-row-sub">${esc(loc ? `Region: ${loc.region}` : 'Check Adventurer Handbook for Domain')}</div>
        </div>
      </div>
      <span class="p-badge mono">${esc(recTitle.startsWith('2pc') ? '2pc Mixed' : '4pc Set')}</span>
    </div>
    ${
      detail?.twoPc
        ? `<div class="p-panel" style="padding:12px 14px;">
             <div class="p-row-title text-gold" style="margin-bottom:4px;">2-Piece Bonus</div>
             <p class="p-kit-desc">${formatGenshinRichText(detail.twoPc)}</p>
           </div>`
        : ''
    }
    ${
      detail?.fourPc
        ? `<div class="p-panel" style="padding:12px 14px;">
             <div class="p-row-title text-mint" style="margin-bottom:4px;">4-Piece Bonus</div>
             <p class="p-kit-desc">${formatGenshinRichText(detail.fourPc)}</p>
           </div>`
        : '<div class="muted" style="font-size:13px;">Set bonus details unavailable for generic/mixed placeholder.</div>'
    }
  `;
}

function formatMainStatExample(char, kitAnalysis, kitScaling = null, substatWeights = null, sandboxCtx = null) {
  const name = char?.meta?.name || 'this character';
  const scaling = resolvePrimaryStat(kitAnalysis, kitScaling);
  const preferredMain = scaling === 'HP' ? 'HP%' : scaling === 'DEF' ? 'DEF%' : scaling === 'EM' ? 'EM' : scaling === 'ER' ? 'ER%' : 'ATK%';

  const candidateKeys = ['def_', 'hp_', 'eleMas', 'atk_', 'enerRech_'];
  let deadKey = 'def_';
  if (substatWeights) {
    const low = candidateKeys.find((k) => Number(substatWeights[k] ?? 0) <= 0.15 && formatStatKey(k) !== preferredMain);
    if (low) deadKey = low;
  } else if (preferredMain === 'DEF%') {
    deadKey = 'hp_';
  }
  const deadMain = formatStatKey(deadKey);
  if (sandboxCtx?.reactionCritDominant && preferredMain !== 'HP%') {
    return `for Lunar/Stellar reactions, an off-set ${preferredMain} Goblet or Sands with CRIT beats a weak Elemental DMG% piece on ${name}`;
  }
  return `an off-set ${preferredMain} Sands beats an on-set ${deadMain} Sands on ${name}`;
}

const CHARACTER_ALIASES = {
  sandrone: ['marionette'],
  tartaglia: ['childe', 'ajax'],
  wanderer: ['scaramouche', 'kunikuzushi', 'hat guy'],
  arlecchino: ['knave', 'peruere'],
  raidenshogun: ['ei', 'baal', 'beelzebul', 'raiden'],
  zhongli: ['morax', 'rex lapis'],
  venti: ['barbatos'],
  nahida: ['kusanali', 'lesser lord kusanali', 'buer'],
  furina: ['focalors'],
  mavuika: ['haborym'],
  anastasya: ['tsaritsa'],
  anastasia: ['tsaritsa'],
  columbina: ['damselette'],
  capitano: ['thrain'],
  dottore: ['zandik'],
  neuvillette: ['iudex'],
  hutao: ['hu tao'],
  fischl: ['amy', 'prinzessin'],
  xingqiu: ['xq'],
  xiangling: ['xl'],
  bennett: ['benny'],
  traveler: ['aether', 'lumine']
};

function matchesCharacterQuery(key, name, query) {
  const q = String(query || '').trim().toLowerCase();
  if (!q) return true;
  if (String(name || '').toLowerCase().includes(q)) return true;
  const normKey = String(key || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (normKey.includes(q.replace(/[^a-z0-9]/g, ''))) return true;
  for (const [aliasKey, aliases] of Object.entries(CHARACTER_ALIASES)) {
    if (normKey.includes(aliasKey) && aliases.some((a) => a.includes(q))) {
      return true;
    }
  }
  return false;
}

function formatGenshinRichText(text) {
  let html = esc(String(text || '').replace(/\\n/g, '\n'));
  html = html.replace(/&lt;color=#([0-9a-fA-F]{6})[0-9a-fA-F]{0,2}&gt;/g, '<span style="color:#$1;font-weight:600;">');
  html = html.replace(/&lt;\/color&gt;/g, '</span>');
  html = html.replace(/&lt;i&gt;([\s\S]*?)&lt;\/i&gt;/g, '<em style="color:var(--p-text-muted);">$1</em>');
  // Colorize Elemental Reaction keywords outside HTML tags
  const rxnRules = [
    [/\b(Hexerei:\s*Secret\s*Rite|Hexerei|Witch's\s*Homework)\b/g, 'p-rxn-hexerei'],
    [/\b(Lunar-Charged|Stellar-Conduct|Electro-Charged|Superconduct|Aggravate|Quicken)\b/g, 'p-rxn-electro'],
    [/\b(Lunar-Bloom|Hyperbloom|Bloom|Spread)\b/g, 'p-rxn-dendro'],
    [/\b(Lunar-Crystallize|Crystallize)\b/g, 'p-rxn-geo'],
    [/\b(Stellar\s+Swirl|Swirl)\b/g, 'p-rxn-anemo'],
    [/\b(Vaporize|Melt|Overloaded|Burgeon|Burning)\b/g, 'p-rxn-pyro'],
    [/\b(Frozen|Shatter)\b/g, 'p-rxn-cryo'],
    [/\b(Stellar\s+Jubilee|Moonsign(?:\s+Benediction)?|Nightsoul(?:'s\s+Blessing)?|Elemental\s+Reactions?)\b/gi, 'p-rxn-leyline']
  ];
  html = html
    .split(/(<[^>]+>)/g)
    .map((part) => {
      if (part.startsWith('<')) return part;
      let out = part;
      for (const [re, cls] of rxnRules) {
        out = out.replace(re, `<span class="p-rxn ${cls}">$1</span>`);
      }
      return out;
    })
    .join('');
  return html;
}

function formatKitTag(kind) {
  const k = String(kind || 'Talent').trim();
  if (!k) return 'Talent';
  return k.charAt(0).toUpperCase() + k.slice(1);
}

function formatPassiveTag(p, idx) {
  const combined = `${p?.name || ''} ${p?.description || ''}`;
  if (/stellar\s+jubilee/i.test(combined)) return 'Stellar';
  const slot = String(p?.slot || '').trim();
  if (slot && slot.toLowerCase() !== 'passive') return formatKitTag(slot);
  if (idx === 0) return 'A1';
  if (idx === 1) return 'A4';
  return 'Utility';
}

function getActiveAccount() {
  return state.viewingPartner && state.partnerAccount ? state.partnerAccount : state.ownAccount;
}

function isReadOnly() {
  return Boolean(state.viewingPartner || (getActiveAccount()?.isReadOnly));
}

function showToast(message, { isError = false, duration = 3200, actionLabel = '', onAction = null } = {}) {
  const el = document.getElementById('proto-toast');
  if (!el) return;
  const errFlag = isError || /failed|expired|unauthorized|error/i.test(String(message || ''));
  const hasAction = Boolean(actionLabel && typeof onAction === 'function');
  el.textContent = '';
  const msgSpan = document.createElement('span');
  msgSpan.className = 'p-toast-msg';
  msgSpan.textContent = String(message || '');
  el.appendChild(msgSpan);
  if (hasAction) {
    const actBtn = document.createElement('button');
    actBtn.type = 'button';
    actBtn.className = 'p-toast-action mono';
    actBtn.textContent = actionLabel;
    actBtn.addEventListener('click', () => {
      clearTimeout(showToast._timer);
      el.hidden = true;
      onAction();
    });
    el.appendChild(actBtn);
  }
  el.classList.toggle('is-error', errFlag);
  el.classList.toggle('has-action', hasAction);
  el.hidden = false;
  clearTimeout(showToast._timer);
  const effectiveDuration = hasAction ? Math.max(duration, 6500) : errFlag ? Math.max(duration, 4800) : duration;
  showToast._timer = setTimeout(() => {
    el.hidden = true;
  }, effectiveDuration);
}

function showLoadingOverlay(message = 'Loading archive...') {
  let el = document.getElementById('proto-loading-overlay');
  if (!el) {
    el = document.createElement('div');
    el.id = 'proto-loading-overlay';
    el.className = 'p-loading-overlay';
    el.setAttribute('role', 'status');
    el.setAttribute('aria-live', 'polite');
    el.innerHTML = `<div class="p-loading-card"><span class="p-loading-spinner" aria-hidden="true"></span><span class="p-loading-msg"></span></div>`;
    document.body.appendChild(el);
  }
  const msgEl = el.querySelector('.p-loading-msg');
  if (msgEl) msgEl.textContent = message;
  el.hidden = false;
}

function hideLoadingOverlay() {
  const el = document.getElementById('proto-loading-overlay');
  if (el) el.hidden = true;
}

function isSessionExpiredError(err) {
  return /unauthorized|session expired|missing session token/i.test(String(err?.message || ''));
}

function handleSessionExpired(reason = 'Your session expired. Please sign in again.') {
  const prevUser = state.sessionUser || '';
  state.isPreviewDemo = false;
  state.sessionUser = null;
  state.ownAccount = null;
  state.partnerAccount = null;
  state.partnerUser = null;
  state.viewingPartner = false;
  state.inspectedCharKey = null;
  setReadOnlyViewState(false);
  logoutAccount();
  try {
    localStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore storage errors
  }
  document.querySelectorAll('.p-modal-backdrop').forEach((m) => {
    if (typeof m._closeModal === 'function') m._closeModal();
    else m.hidden = true;
  });
  const scanBanner = document.getElementById('proto-scan-banner');
  if (scanBanner) scanBanner.hidden = true;
  const shell = document.getElementById('proto-shell');
  const login = document.getElementById('proto-login');
  if (shell) shell.hidden = true;
  if (login) login.hidden = false;
  const userInp = document.getElementById('proto-username');
  if (userInp && prevUser && !userInp.value) userInp.value = prevUser;
  const errEl = document.getElementById('proto-login-error');
  if (errEl) errEl.textContent = reason;
  showToast(reason, { isError: true, duration: 5000 });
}

function withViewTransition(updateFn) {
  const safeUpdate = () => {
    try {
      updateFn();
    } catch (err) {
      console.error('View transition render error:', err);
      showToast(`Render error: ${err.message}`);
    }
  };
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (typeof document.startViewTransition === 'function' && !reduced) {
    return document.startViewTransition(safeUpdate);
  }
  safeUpdate();
  return null;
}

function attachCardTilt(container) {
  if (!window.matchMedia?.('(hover: hover)').matches) return;
  container.querySelectorAll('.p-char-tile, .p-weapon-card').forEach((card) => {
    card.addEventListener('pointermove', (e) => {
      const rect = card.getBoundingClientRect();
      const px = (e.clientX - rect.left) / rect.width;
      const py = (e.clientY - rect.top) / rect.height;
      card.style.setProperty('--mx', `${(px * 100).toFixed(1)}%`);
      card.style.setProperty('--my', `${(py * 100).toFixed(1)}%`);
      card.style.setProperty('--rx', `${((0.5 - py) * 7).toFixed(2)}deg`);
      card.style.setProperty('--ry', `${((px - 0.5) * 7).toFixed(2)}deg`);
      card.style.setProperty('--ty', '-3px');
    });
    card.addEventListener('pointerleave', () => {
      card.style.setProperty('--rx', '0deg');
      card.style.setProperty('--ry', '0deg');
      card.style.setProperty('--ty', '0px');
    });
  });
}

const RESIN_CAP = 200;
const CONDENSED_CAP = 5;
const CONDENSED_COST = 60;
const RESIN_REGEN_MS = 8 * 60 * 1000;
let resinTickerId = null;
let walletSaveChain = Promise.resolve();
let walletSavePending = 0;
let lastLocalWalletEditMs = 0;

if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', (ev) => {
    if (walletSavePending > 0) {
      ev.preventDefault();
      ev.returnValue = '';
    }
  });
}

function syncResinSavingBadge(account) {
  const regenEl = document.getElementById('p-resin-regen');
  if (!regenEl) return;
  if (walletSavePending > 0) {
    regenEl.textContent = 'SAVING…';
    regenEl.classList.remove('p-badge-coral');
    regenEl.classList.add('p-badge-amber');
    return;
  }
  const live = calcLiveResinState(account?.wallet);
  regenEl.textContent = live.regenLabel;
  regenEl.classList.remove('p-badge-amber');
  regenEl.classList.toggle('p-badge-coral', live.isCapped);
}

function enqueueWalletSave(username, walletSnapshot) {
  lastLocalWalletEditMs = Date.now();
  if (state.isPreviewDemo) return Promise.resolve({ ok: true, mode: 'demo' });
  walletSavePending += 1;
  const run = walletSaveChain
    .catch(() => {})
    .then(() => saveAccountSection(username, 'wallet', walletSnapshot));
  walletSaveChain = run.finally(() => {
    walletSavePending = Math.max(0, walletSavePending - 1);
  });
  return run;
}

function clearResinTicker() {
  if (resinTickerId) {
    clearInterval(resinTickerId);
    resinTickerId = null;
  }
}

function calcLiveResinState(wallet, nowMs = Date.now()) {
  const baseResin = Math.max(0, Math.min(RESIN_CAP, Math.floor(Number(wallet?.resin ?? 160))));
  const condensed = Math.max(0, Math.min(CONDENSED_CAP, Math.floor(Number(wallet?.condensedResin ?? 0))));
  const updatedMs = wallet?.resinUpdatedAt ? Date.parse(wallet.resinUpdatedAt) : NaN;
  let current = baseResin;
  let remainderMs = 0;

  if (Number.isFinite(updatedMs) && baseResin < RESIN_CAP) {
    const elapsedMs = Math.max(0, nowMs - updatedMs);
    const gained = Math.floor(elapsedMs / RESIN_REGEN_MS);
    current = Math.min(RESIN_CAP, baseResin + gained);
    remainderMs = current >= RESIN_CAP ? 0 : elapsedMs % RESIN_REGEN_MS;
  }

  const missing = Math.max(0, RESIN_CAP - current);
  const msToFull = missing === 0 ? 0 : Math.max(0, missing * RESIN_REGEN_MS - remainderMs);
  const minsToFull = Math.ceil(msToFull / 60000);
  const fullH = Math.floor(minsToFull / 60);
  const fullM = minsToFull % 60;
  const isCapped = missing === 0;
  const regenLabel = isCapped ? 'CAPPED' : `Full in ${fullH}h ${String(fullM).padStart(2, '0')}m`;
  const pct = Math.round((current / RESIN_CAP) * 100);

  return { current, condensed, remainderMs, missing, isCapped, regenLabel, pct };
}

function getFragileResinCount(inventory) {
  const raw = inventory?.FragileResin;
  if (raw == null) return 0;
  const val = typeof raw === 'object' ? raw.count : raw;
  return Math.max(0, Math.floor(Number(val) || 0));
}

function setActiveTab(tab) {
  if (!VIEW_TITLES[tab]) return;
  if (tab !== 'hud') clearResinTicker();
  withViewTransition(() => {
    state.activeTab = tab;
    document.querySelectorAll('[data-ptab]').forEach((btn) => {
      const isActive = btn.dataset.ptab === tab;
      btn.classList.toggle('active', isActive);
      if (isActive) btn.setAttribute('aria-current', 'page');
      else btn.removeAttribute('aria-current');
    });
    const titleEl = document.getElementById('proto-view-title');
    if (titleEl) titleEl.textContent = VIEW_TITLES[tab];
    renderActiveView();
  });
}

function isAdminUser() {
  return String(state.sessionUser || state.ownAccount?.user || '').trim().toLowerCase() === 'almondeluna';
}

async function handleCreateInviteClick(btn) {
  if (!isAdminUser()) return;
  const orig = btn?.textContent || '+ Invite';
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Generating...';
  }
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
    if (isSessionExpiredError(err)) {
      handleSessionExpired();
      return;
    }
    showToast(err?.message || 'Failed to create invite link', { isError: true });
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = orig;
    }
  }
}

function updateChrome() {
  const syncDot = document.getElementById('proto-sync-dot');
  const syncLabel = document.getElementById('proto-sync-label');
  const offline = isOfflineMode();
  if (syncDot) {
    const syncText = offline ? 'Local Preview (Offline)' : 'Apps Script Synced';
    syncDot.classList.toggle('is-offline', offline);
    syncDot.setAttribute('role', 'status');
    syncDot.setAttribute('aria-label', syncText);
    syncDot.title = syncText;
  }
  if (syncLabel) syncLabel.textContent = offline ? 'Local Preview' : 'Apps Script Sync';

  const roPill = document.getElementById('proto-readonly-pill');
  if (roPill) roPill.hidden = !isReadOnly();

  const serverBtn = document.getElementById('proto-server-btn');
  if (serverBtn) {
    const info = getServerResetInfo(state.serverId);
    serverBtn.textContent = `${state.serverId} · ${info.countdownText || '--h --m'}`;
    serverBtn.title = `${info.server.label} · ${info.shortDate || info.inGameDay} · Daily reset in ${info.countdownText || '--h --m'}`;
  }
}

function populateAccountSelect() {
  const sel = document.getElementById('proto-account-select');
  if (!sel || !state.sessionUser) return;
  const rawUsers = state.visibleUsers?.length ? state.visibleUsers : [{ user: state.sessionUser, displayName: state.sessionUser }];
  const users = rawUsers.map((u) => (typeof u === 'string' ? { user: u, displayName: u } : u));
  sel.innerHTML = users
    .map((u) => {
      const key = u.user;
      const name = u.displayName || key;
      const label = key === state.sessionUser ? `${name} (You)` : `${name} (Partner)`;
      const selected = (state.viewingPartner ? state.partnerUser : state.sessionUser) === key ? 'selected' : '';
      return `<option value="${esc(key)}" ${selected}>${esc(label)}</option>`;
    })
    .join('');
}

async function applySession(res) {
  const userKey = res.account?.user || res.user;
  state.sessionUser = userKey;
  state.ownAccount = res.account;
  state.visibleUsers = res.visibleUsers?.length ? res.visibleUsers : [{ user: userKey, displayName: res.account?.displayName || userKey }];
  state.viewingPartner = false;
  state.partnerAccount = null;
  state.partnerUser = null;
  setReadOnlyViewState(false);

  const savedServer = localStorage.getItem(`aaru_server_${userKey}`);
  if (savedServer && SERVER_REGIONS[savedServer]) state.serverId = savedServer;

  document.getElementById('proto-login').hidden = true;
  document.getElementById('proto-shell').hidden = false;

  populateAccountSelect();
  updateChrome();
  renderActiveView();
  checkExportFolderBanner({ requestPermission: false, quiet: true });
}

/* ---------- View 1: Today (HUD) ---------- */
const queueMatHydrationSeen = new Set();
function hydrateQueueMaterials(queue, tabName) {
  const missing = (queue || []).filter((t) => {
    if (!t?.characterKey || queueMatHydrationSeen.has(t.characterKey)) return false;
    const cm = getCharacterMeta(t.characterKey);
    return !cm.talentBook || !cm.bossMat;
  });
  if (!missing.length) return;
  for (const t of missing) queueMatHydrationSeen.add(t.characterKey);
  Promise.allSettled(missing.map((t) => ensureCharacterMaterials(t.characterKey))).then((results) => {
    let anyHydrated = false;
    results.forEach((res, idx) => {
      if (res.status === 'fulfilled' && res.value) {
        anyHydrated = true;
      } else if (res.status === 'rejected') {
        queueMatHydrationSeen.delete(missing[idx].characterKey);
      }
    });
    if (anyHydrated && state.activeTab === tabName) {
      renderActiveView();
    }
  });
}

function renderTodayView(container, account) {
  const readOnly = isReadOnly();
  const disabled = readOnly ? 'disabled' : '';
  const wallet = account.wallet || {};
  const inventory = account.inventory || {};
  const patchCal = getPatchCalendarInfo(state.serverId);
  const todayName = patchCal.inGameDay || 'Monday';
  const scheduleDay = patchCal.effectiveScheduleDay || todayName;

  const queue = sortAndLabelPrefarmQueue(account.prefarmQueue || []);
  hydrateQueueMaterials(queue, 'hud');
  const waterfall = calculateWaterfallPrefarm(queue, inventory, wallet);
  const sharedPool = calculatePrioritySharedPool(queue, inventory, wallet, scheduleDay);
  const poolItems = Array.isArray(sharedPool) ? sharedPool : [];
  const twoPass = calculateTwoPassMilestonePlan(queue, inventory, wallet, state.serverId);
  const moraStrategy = calcMoraStrategy(account, poolItems, twoPass, patchCal);

  const spares = calcSpareReserves(account, poolItems);
  const wits = calcEffectiveHerosWit(inventory);
  const purse = calcCoinPurse(wallet);
  const wishGoal = { ...DEFAULT_WISH_GOAL, ...(wallet.wishGoal || {}), daysRemaining: patchCal.daysToNextPhase };
  const wishProj = calcWishGoalProjection(wallet, wishGoal);
  const resinState = calcLiveResinState(wallet);
  const fragileResin = getFragileResinCount(inventory);

  const targetsWithTel = queue.map((t) => {
    const readiness = calcTargetReadinessPct(waterfall.get(t.id) || []);
    const tel = calcTargetTelemetry(t, poolItems, state.serverId || 'NA');
    const ms = twoPass.byId.get(t.id) || null;
    return { ...t, readiness, telemetry: tel, ms };
  });

  const activeItems = poolItems.filter((item) => {
    if (item.kind === 'mora' || item.kind === 'exp') return false;
    if (!state.focusedTargetId) return item.deficit > 0;
    return (item.alloc?.targets || []).some((c) => c.characterKey === state.focusedTargetId || c.targetId === state.focusedTargetId);
  });
  const allBottlenecks = activeItems.filter((i) => i.deficit > 0).slice(0, 12);
  const topBottlenecks = state.hudShowAllBottlenecks ? allBottlenecks : allBottlenecks.slice(0, 4);
  const hiddenBottleneckCount = Math.max(0, allBottlenecks.length - 4);

  const DOMAIN_CYCLES = [
    { day: 'Monday', label: 'Mon/Thu', days: ['Monday', 'Thursday'] },
    { day: 'Tuesday', label: 'Tue/Fri', days: ['Tuesday', 'Friday'] },
    { day: 'Wednesday', label: 'Wed/Sat', days: ['Wednesday', 'Saturday'] },
    { day: 'Sunday', label: 'Sun · All', days: ['Sunday'] }
  ];
  const todayCycleDay =
    patchCal.isAllDomainsOpenSurge || scheduleDay === 'Sunday'
      ? 'Sunday'
      : DOMAIN_CYCLES.find((c) => c.days.includes(todayName))?.day || 'Monday';
  const selectedCycleDay = state.hudDomainCycle || todayCycleDay;
  const isPreviewingOtherCycle = selectedCycleDay !== todayCycleDay;
  const focusedTargetMeta = state.focusedTargetId ? getCharacterMeta(state.focusedTargetId) : null;

  const enrichDomainsForDay = (dayKey) => {
    const rawDomains = getDomainScheduleForDay(dayKey) || [];
    return rawDomains
      .map((dom) => {
        const rewardNorms = new Set((dom.rewards || []).map((r) => normalizeAssetKey(r.key)));
        const rewardNames = new Set((dom.rewards || []).map((r) => r.name));
        const matches = [];
        for (const t of queue) {
          if (dom.domainType === 'Talent' && t.characterKey) {
            const cm = getCharacterMeta(t.characterKey);
            if (rewardNorms.has(cm.domainMatKey) || rewardNames.has(cm.talentBook)) {
              matches.push({ badge: t.tierLabel, name: cm.name, characterKey: t.characterKey });
            }
          } else if (dom.domainType === 'Weapon' && t.weaponKey) {
            const wm = getWeaponMeta(t.weaponKey);
            if (rewardNorms.has(wm.domainMatKey)) {
              matches.push({ badge: t.tierLabel, name: wm.name, characterKey: t.characterKey || '' });
            }
          }
        }
        return { ...dom, matches };
      })
      .filter((dom) => !state.focusedTargetId || dom.matches.some((m) => m.characterKey === state.focusedTargetId))
      .sort((a, b) => b.matches.length - a.matches.length);
  };

  const todayDomains = enrichDomainsForDay(scheduleDay);
  const enrichedDomains = isPreviewingOtherCycle ? enrichDomainsForDay(selectedCycleDay) : todayDomains;

  const dailyList = account.checklist?.daily || [];
  const weeklyList = account.checklist?.weekly || [];
  const dailyOpenItems = dailyList.filter((c) => !c.done);
  const weeklyOpenItems = weeklyList.filter((c) => !c.done);
  const completedRemItems = [
    ...dailyList.filter((c) => c.done).map((c) => ({ ...c, group: 'daily' })),
    ...weeklyList.filter((c) => c.done).map((c) => ({ ...c, group: 'weekly' }))
  ];
  const dailyOpen = dailyOpenItems.length;
  const weeklyOpen = weeklyOpenItems.length;
  const totalRem = dailyList.length + weeklyList.length;
  const doneRem = totalRem - (dailyOpen + weeklyOpen);
  const remPct = totalRem > 0 ? Math.round((doneRem / totalRem) * 100) : 100;
  const topDomain = todayDomains.find((d) => d.matches.length > 0);
  const guaranteedResin = poolItems
    .filter((i) => i.kind !== 'weeklyBoss' && i.kind !== 'mora' && i.kind !== 'exp' && !i.bossUnreleased)
    .reduce((sum, i) => sum + (Number(i.farmingCost?.resin) || 0), 0);
  const guaranteedMatDays = +(guaranteedResin / 180).toFixed(1);
  const daysToPatch = Math.max(0, Number(patchCal.daysToNextPhase) || 0);
  const resinSlackDays = +(daysToPatch - guaranteedMatDays).toFixed(1);
  const resinSlackTone =
    guaranteedMatDays <= 0 || resinSlackDays >= 1
      ? 'p-badge-mint'
      : resinSlackDays >= 0
        ? 'p-badge-amber'
        : 'p-badge-coral';
  const resinSlackBadge =
    guaranteedMatDays <= 0
      ? 'Mats Covered'
      : resinSlackDays >= 1
        ? `+${resinSlackDays}d Flex`
        : resinSlackDays >= 0
          ? 'On Pace'
          : `${Math.abs(resinSlackDays)}d Tight`;
  const resinSlackLine =
    guaranteedMatDays <= 0
      ? `All farmable books, weapon mats & bosses are covered — free to run Artifacts or bank for ${patchCal.nextLabel}.`
      : resinSlackDays >= 1
        ? `Guaranteed mats need ~${guaranteedMatDays}d of ${daysToPatch}d before ${patchCal.nextLabel} (~${resinSlackDays} flex days for Artifacts or contingency weapons).`
        : resinSlackDays >= 0
          ? `Guaranteed mats need ~${guaranteedMatDays}d of ${daysToPatch}d left — stay on Books/Bosses and hold Artifact Resin.`
          : `Guaranteed mats need ~${guaranteedMatDays}d vs. ${daysToPatch}d left — finish #1 Lv.80 Ready first and hold Fragile Resin.`;
  const launchPrepLine =
    daysToPatch <= 2
      ? `Launch Eve: Bank 5 Condensed Resin (300) + hold Original Resin before maintenance → enter ${patchCal.nextLabel} with ~460–500 Day-1 Resin.`
      : daysToPatch <= 14
        ? `7.3 Prep (${daysToPatch}d to ${patchCal.nextPhaseDateShort}): New sets (Epochal Advent · Empyrean Sojourn) & new Boss drop Day 1 — save Fragile Resin.`
        : '';
  const moraBadgeCls =
    moraStrategy.statusTone === 'coral' ? 'p-badge-coral' : moraStrategy.statusTone === 'gold' ? 'p-badge-amber' : 'p-badge-mint';
  const pivotBadgeCls = twoPass.pivotTone === 'mint' ? 'p-badge-mint' : 'p-badge-amber';
  const leadTarget = targetsWithTel[0] || null;
  const leadMeta = leadTarget ? getCharacterMeta(leadTarget.characterKey) : null;
  const leadEl = leadMeta ? String(leadMeta.element || '').toLowerCase() : '';
  const featuredKeys = (patchCal.nextFeaturedKeys || []).length
    ? patchCal.nextFeaturedKeys
    : targetsWithTel.slice(0, 2).map((t) => t.characterKey);

  const nextVerCode = (patchCal.nextLabel || '7.3').split(' ')[0];
  container.innerHTML = `
    <section class="p-patch-bar p-hud-hero p-hud-poster p-hud-overdrive" ${leadEl ? `data-el="${esc(leadEl)}"` : ''} aria-label="Genshin Patch &amp; Domain Calendar">
      <div class="p-hud-poster-watermark" aria-hidden="true">${esc(nextVerCode)}</div>
      ${
        leadTarget
          ? `<div class="p-hud-poster-bg" aria-hidden="true">
               ${renderGachaSplash(leadTarget.characterKey, '')}
               <div class="p-hud-halftone"></div>
             </div>`
          : ''
      }
      <div class="p-patch-primary">
        <div class="p-patch-now">
          <span class="p-badge p-hero-pill-date mono">${esc(patchCal.shortDate)} · ${esc(patchCal.currentLabel)} · DAY ${patchCal.dayInPatch}/42</span>
          ${
            patchCal.isAllDomainsOpenSurge
              ? `<span class="p-badge p-hero-pill-open mono" title="First 7 days of the banner half: all Talent and Weapon domains are unlocked daily"><span class="p-hero-dot" aria-hidden="true"></span>ALL DOMAINS OPEN · ${patchCal.surgeDaysRemaining}D LEFT</span>`
              : `<span class="p-badge p-hero-pill-date mono">DAILY RESET · ${esc(patchCal.countdownText)}</span>`
          }
        </div>
        <div class="p-hud-poster-lockup">
          <h2 class="p-hud-hero-title">${esc(patchCal.nextPatchTitle || patchCal.nextLabel)}</h2>
          <div class="p-hero-poster-cast mono">
            ${patchCal.nextPatchTitle ? `<span class="p-hero-poster-phase">${esc(patchCal.nextLabel).toUpperCase()}</span>` : ''}
            ${patchCal.nextPatchTitle && patchCal.nextBannerNote ? '<span class="p-hero-poster-sep" aria-hidden="true">·</span>' : ''}
            ${patchCal.nextBannerNote ? `<span class="p-hero-poster-names">${esc(patchCal.nextBannerNote).toUpperCase()}</span>` : ''}
          </div>
        </div>
        <div class="p-hero-domain-ledger mono" title="Remaining domain days before ${esc(patchCal.nextLabel)}">
          <span class="p-hero-local-time">DROPS ${esc(patchCal.nextLocalTimeText || patchCal.nextDualTzText)}</span>
          <span class="p-route-stops">
            <span class="p-route-dot"><i></i>${patchCal.monThuSlots} M/TH</span>
            <span class="p-route-dot"><i></i>${patchCal.tueFriSlots} TU/F</span>
            <span class="p-route-dot"><i></i>${patchCal.wedSatSlots} W/SA</span>
            <strong class="p-route-dot is-mint"><i></i>${patchCal.sunSlots} ALL-OPEN</strong>
          </span>
        </div>
      </div>

      <div class="p-patch-metrics p-ticket-stub" title="Countdown &amp; Natural Original Resin before ${esc(patchCal.nextLabel)}">
        <span class="p-ticket-foil" aria-hidden="true"></span>
        <div class="p-ticket-stub-top">
          <div class="p-transit-stamp mono" aria-hidden="true">
            <span class="p-transit-stamp-inner">${esc(nextVerCode)}</span>
          </div>
          <span class="p-zine-barcode p-stub-barcode" aria-hidden="true"></span>
        </div>
        <div class="p-ticket-stub-time mono">${esc(patchCal.countdownToNextText)}</div>
        <div class="p-ticket-stub-resin mono">
          ${renderAssetIcon('materials', 'OriginalResin', 'Original Resin', 'icon-xs')}
          <span data-count-to="${patchCal.naturalResinToNext}" data-count-prefix="~">~${patchCal.naturalResinToNext.toLocaleString()}</span>
        </div>
        <span class="p-ticket-serial mono" aria-hidden="true">№ ${String(patchCal.dayInPatch).padStart(2, '0')}/42</span>
      </div>
    </section>

    <section class="p-resin-dispatch" aria-label="Resin Dispatch">
      <div class="p-resin-main">
        <div class="p-resin-head">
          <div class="p-resin-id">
            ${renderAssetIcon('materials', 'OriginalResin', 'Original Resin', 'icon-sm')}
            <div class="p-resin-readout">
              <span class="p-res-label">Resin Dispatch</span>
              <div class="p-resin-val-row">
                <strong id="p-resin-current" class="p-resin-val mono ${resinState.isCapped ? 'text-amber' : 'text-cyan'}">${resinState.current}<span class="p-resin-cap">/200</span></strong>
                <span id="p-resin-regen" class="p-badge mono ${walletSavePending > 0 ? 'p-badge-amber' : resinState.isCapped ? 'p-badge-coral' : ''}" aria-live="polite">${esc(walletSavePending > 0 ? 'SAVING…' : resinState.regenLabel)}</span>
              </div>
            </div>
          </div>
          <div class="p-resin-stamps">
            <div class="p-resin-condensed" title="Condensed Resin (${resinState.condensed}/5 — ${CONDENSED_COST} Original Resin each)">
              <span class="p-resin-sub-lbl mono">CONDENSED</span>
              <div class="p-resin-pips" aria-label="${resinState.condensed} of 5 Condensed Resin">
                ${[0, 1, 2, 3, 4].map((i) => `<span class="p-resin-pip${i < resinState.condensed ? ' is-filled' : ''}" aria-hidden="true"></span>`).join('')}
              </div>
              <span class="p-resin-pip-num mono">${resinState.condensed}/5</span>
            </div>
            <div class="p-resin-fragile" title="Fragile Resin in Bag (from GOOD v3 scan — 60 Resin each)">
              ${renderAssetIcon('materials', 'FragileResin', 'Fragile Resin', 'icon-xs')}
              <span class="mono">×${fragileResin.toLocaleString()}</span>
            </div>
          </div>
        </div>

        <div class="p-resin-ruler-wrap">
          <div class="p-resin-ruler" role="progressbar" aria-label="Original Resin" aria-valuemin="0" aria-valuemax="200" aria-valuenow="${resinState.current}" data-resin-progress>
            <div id="p-resin-fill" class="p-resin-fill ${resinState.isCapped ? 'is-capped' : ''}" style="width:${resinState.pct}%;"></div>
            <div class="p-resin-ticks" aria-hidden="true">
              <span></span><span></span><span></span><span></span><span></span><span></span>
            </div>
          </div>
          <div class="p-resin-scale mono" aria-hidden="true">
            <span>0</span><span>40</span><span>80</span><span>120</span><span>160</span><span>200</span>
          </div>
        </div>
      </div>

      <div class="p-resin-actions">
        <div id="p-resin-action-rail" class="p-resin-rail">
          <button type="button" class="p-btn p-btn-outline p-btn-xs mono" data-p-resin-act="spend20" ${readOnly || resinState.current < 20 ? 'disabled' : ''} title="Spend 20 Original Resin (Domain / Ley Line)">-20</button>
          <button type="button" class="p-btn p-btn-outline p-btn-xs mono" data-p-resin-act="spend40" ${readOnly || resinState.current < 40 ? 'disabled' : ''} title="Spend 40 Original Resin (World Boss)">-40</button>
          <button type="button" class="p-btn p-btn-outline p-btn-xs mono" data-p-resin-act="condense" ${readOnly || resinState.current < CONDENSED_COST || resinState.condensed >= CONDENSED_CAP ? 'disabled' : ''} title="Craft 1 Condensed Resin (-${CONDENSED_COST} Original, +1 Condensed)">Condense</button>
          <button type="button" class="p-btn p-btn-outline p-btn-xs mono" data-p-resin-act="useCond" ${readOnly || resinState.condensed <= 0 ? 'disabled' : ''} title="Spend 1 Condensed Resin">-1 Cond</button>
          ${!readOnly ? `<button type="button" id="p-resin-edit-btn" class="p-inline-edit-btn" aria-expanded="false" aria-controls="p-resin-edit-form">Edit</button>` : ''}
        </div>
        ${
          !readOnly
            ? `<form id="p-resin-edit-form" class="p-resin-edit-form" hidden>
                 <label class="p-resin-edit-field mono">
                   <span>Resin</span>
                   <input type="number" id="p-resin-edit-orig" class="p-input mono" min="0" max="200" step="1" value="${resinState.current}" aria-label="Current Original Resin (0 to 200)" />
                 </label>
                 <label class="p-resin-edit-field mono">
                   <span>Cond</span>
                   <input type="number" id="p-resin-edit-cond" class="p-input mono" min="0" max="5" step="1" value="${resinState.condensed}" aria-label="Condensed Resin (0 to 5)" />
                 </label>
                 <button type="submit" class="p-btn p-btn-primary p-btn-xs">Save</button>
                 <button type="button" id="p-resin-edit-cancel" class="p-btn p-btn-ghost p-btn-xs" aria-label="Cancel resin edit">×</button>
               </form>`
            : ''
        }
      </div>
    </section>

    <section class="p-resource-strip" aria-label="Account Reserves">
      <div class="p-res-cell">
        ${renderAssetIcon('materials', 'Mora', 'Mora', 'icon-sm')}
        <div class="p-res-meta">
          <div class="p-res-head-inline">
            <span class="p-res-label">Spare Mora</span>
            <span class="p-badge mono ${moraBadgeCls}">${esc(moraStrategy.badgeText)}</span>
            ${!readOnly ? `<button type="button" id="p-hud-edit-mora" class="p-inline-edit-btn" aria-expanded="false" aria-controls="p-hud-mora-form" title="GOOD scans can't read Mora — click to update bag Mora">Edit</button>` : ''}
          </div>
          <span class="p-res-value mono ${spares.isMoraBroke ? 'text-coral' : 'text-mint'}">${spares.spareMora >= 0 ? `+${formatCompact(spares.spareMora)}` : formatCompact(spares.spareMora)}</span>
          <div id="p-hud-mora-readout" class="p-res-sub mono">${formatCompact(spares.bagMora)} bag · ${formatCompact(spares.committedMora)} max (${formatCompact(moraStrategy.funcNeededMora)} Lv.80)</div>
          <form id="p-hud-mora-form" class="p-inline-mora-form" hidden>
            <input type="number" id="p-hud-mora-input" class="p-input mono" min="0" step="10000" value="${Math.round(spares.bagMora)}" aria-label="Bag Mora" />
            <span id="p-hud-mora-preview" class="p-mora-preview mono" aria-live="polite">= ${formatCompact(spares.bagMora)}</span>
            <button type="submit" class="p-btn p-btn-primary p-btn-xs">Save</button>
            <button type="button" id="p-hud-mora-cancel" class="p-btn p-btn-ghost p-btn-xs" aria-label="Cancel Mora edit">×</button>
          </form>
        </div>
      </div>
      <div class="p-res-cell">
        ${renderAssetIcon('materials', 'HerosWit', "Hero's Wit", 'icon-sm')}
        <div class="p-res-meta">
          <div class="p-res-head-inline">
            <span class="p-res-label">Spare Hero's Wit</span>
            <button type="button" class="p-inline-edit-btn" data-p-goto-vault>Vault ›</button>
          </div>
          <span class="p-res-value mono ${spares.isWitsBroke ? 'text-coral' : 'text-mint'}">${spares.spareWits >= 0 ? `+${Math.round(spares.spareWits)}` : Math.round(spares.spareWits)} Eq.</span>
          <span class="p-res-sub mono">${Math.floor(wits.effectiveTotal).toLocaleString()} total (${wits.wits4} 4★)</span>
        </div>
      </div>
      <button type="button" id="p-open-wish-planner" class="p-res-cell p-res-cell-btn" title="Open Wish &amp; Pity Breakdown (Character &amp; Weapon banners kept separate)">
        ${renderAssetIcon('materials', 'Primogem', 'Primogem', 'icon-sm')}
        <div class="p-res-meta">
          <div class="p-res-head-inline">
            <span class="p-res-label">Wish Stash</span>
            <span class="p-res-link mono">Pity &amp; Plan ›</span>
          </div>
          <span class="p-res-value mono text-gold" data-count-to="${purse.limitedPulls}" data-count-suffix=" Pulls">${purse.limitedPulls.toLocaleString()} Pulls</span>
          <span class="p-res-sub mono">~${wishProj.projectedLiquidPulls} liquid by ${esc(patchCal.nextPhaseDateShort)} (${wishProj.daysRemaining}d)</span>
        </div>
      </button>
    </section>

    ${
      twoPass.pivotHeadline || moraStrategy.recommendation || queue.length
        ? `<section class="p-strategy-strip" aria-label="Resin &amp; Build Order">
             <div class="p-strategy-cell">
               <div class="p-strategy-head">
                 <strong class="p-spotlight-title">${esc(twoPass.pivotHeadline || 'Build Order (Lv.80 Ready → Crowns)')}</strong>
                 <span class="p-badge mono ${pivotBadgeCls}">Lv.80 → Crown</span>
               </div>
               <ul class="p-strategy-bullets">
                 ${(twoPass.pivotDetail || 'Get Lv.80 & Lv.8 Talents ready for each target before spending Crowns.')
                   .split(/(?<=\.)\s+/)
                   .filter(Boolean)
                   .map((line) => `<li>${esc(line)}</li>`)
                   .join('')}
                 ${twoPass.surgeWarning ? `<li class="is-warn">${esc(twoPass.surgeWarning)}</li>` : ''}
               </ul>
             </div>
             <div class="p-strategy-cell p-strategy-domain-cell">
               <div class="p-strategy-head">
                 <div>
                   <span class="p-filter-lbl mono">RESIN SLACK · ${esc(patchCal.nextLabel).toUpperCase()}</span>
                   <strong class="p-spotlight-title" style="display:block;">${
                     guaranteedMatDays <= 0
                       ? 'Guaranteed Mats Ready'
                       : `~${guaranteedMatDays}d Needed · ${daysToPatch}d Left`
                   }</strong>
                 </div>
                 <span class="p-badge mono ${resinSlackTone}">${esc(resinSlackBadge)}</span>
               </div>
               <ul class="p-strategy-bullets">
                 <li>${esc(resinSlackLine)}</li>
                 ${launchPrepLine ? `<li class="${daysToPatch <= 2 ? 'is-warn' : ''}">${esc(launchPrepLine)}</li>` : ''}
               </ul>
               <div class="p-mora-plan-row">
                 <span class="p-stamp mono">MORA PLAN</span>
                 <span class="p-mora-note">${esc(moraStrategy.recommendation)}</span>
               </div>
             </div>
           </section>`
        : ''
    }

    <div class="p-grid-2">
      <div class="p-list" style="gap:20px;">
        <section class="p-panel">
          <div class="p-panel-head" style="flex-wrap:wrap;gap:10px;">
            <h2 class="p-panel-title">Build Queue &amp; Missing Materials</h2>
            <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
              ${
                state.focusedTargetId
                  ? `<button type="button" class="p-btn p-btn-ghost p-btn-xs mono" data-p-clear-focus>Filtered: ${esc(focusedTargetMeta?.name || state.focusedTargetId)} ×</button>`
                  : ''
              }
              ${renderArchiveFreshnessStampHtml(account, readOnly)}
            </div>
          </div>

          ${
            targetsWithTel.length
              ? `<div class="p-dual-key mono" aria-hidden="true">
                   <span><i class="is-gold"></i>Lv.80 Ready</span>
                   <span><i class="is-mint"></i>Full Max</span>
                 </div>`
              : ''
          }
          <div class="p-target-grid">
            ${targetsWithTel
              .map((t) => {
                const cm = getCharacterMeta(t.characterKey);
                const el = String(cm.element || '').toLowerCase();
                const active = state.focusedTargetId === t.characterKey ? 'is-active' : '';
                const funcPct = t.ms?.funcPct ?? t.readiness;
                const bookSlotHint = t.ms?.bookName
                  ? `${t.ms.bookName} (${t.ms.bookDays.join('/') || 'Sun'} · ${t.ms.dedicatedSlotsBeforeBanner}d)`
                  : t.telemetry.etaLabel;
                return `
                  <button type="button" class="p-target-card ${active}" data-el="${esc(el)}" data-p-focus="${esc(t.characterKey)}" aria-pressed="${Boolean(active)}">
                    <div class="p-target-shell">
                      <div class="p-target-portrait">${renderAssetIcon('characters', t.characterKey, cm.name, 'icon-hud-char')}</div>
                      <div class="p-target-body">
                        <div class="p-target-head">
                          <strong class="p-target-name">${esc(cm.name)}</strong>
                          <span class="mono p-target-pct ${funcPct >= 100 ? 'text-mint' : 'text-gold'}">${
                            t.readiness >= 100 ? 'Max Ready' : funcPct >= 100 ? `Lv.80 ✓ · ${t.readiness}%` : `Lv.80 ${funcPct}% · Max ${t.readiness}%`
                          }</span>
                        </div>
                        <div class="p-bar p-bar-dual" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${funcPct}" aria-label="${esc(cm.name)}: Lv.80 Ready ${funcPct}%, Full Max ${t.readiness}%" title="Lv.80 Ready (${esc(t.ms?.funcLabel || 'Lv.80')}): ${funcPct}% · Full Max: ${t.readiness}%">
                          <span class="p-bar-func" style="width:${funcPct}%;"></span>
                          <span class="p-bar-max" style="width:${t.readiness}%;"></span>
                        </div>
                        <div class="p-row-sub mono p-target-meta">${esc(t.tierLabel)} · ${esc(bookSlotHint)}${t.ms?.bossUnreleased ? ' · 7.3 Boss' : ''}</div>
                      </div>
                    </div>
                  </button>`;
              })
              .join('') || '<div class="p-empty-inline"><span class="muted">No active targets in Prefarm Queue.</span><button type="button" class="p-btn p-btn-outline p-btn-xs" data-p-goto-prefarm>+ Add Target in Prefarm</button></div>'}
          </div>

          <div class="p-mat-list">
            ${
              topBottlenecks.length
                ? topBottlenecks
                    .map((item) => {
                      const pct = item.neededTotal > 0 ? Math.min(100, Math.round((item.owned / item.neededTotal) * 100)) : 100;
                      const who = (item.alloc?.targets || item.consumers || [])
                        .map((c) => c.characterName || getCharacterMeta(c.characterKey).name)
                        .join(', ');
                      return `
                        <button type="button" class="p-row p-row-clickable" data-p-jump-mat="${esc(item.name)}" title="Open in Vault">
                          <div class="p-row-left">
                            ${renderAssetIcon('materials', item.key, item.name, 'icon-xs')}
                            <div>
                              <div class="p-row-title">${esc(item.name)}</div>
                              <div class="p-row-sub">${esc(who)}</div>
                            </div>
                          </div>
                          <div style="display:flex;align-items:center;gap:10px;">
                            <div class="p-bar"><span style="width:${pct}%"></span></div>
                            <span class="mono text-coral p-mat-deficit">-${item.deficit.toLocaleString()}</span>
                          </div>
                        </button>`;
                    })
                    .join('')
                : '<div class="muted p-empty-note">All tracked materials for this selection are satisfied.</div>'
            }
            ${
              hiddenBottleneckCount > 0
                ? `<button type="button" class="p-mat-more-btn mono" data-p-toggle-bottlenecks>${
                    state.hudShowAllBottlenecks
                      ? 'Show top 4 bottlenecks ▴'
                      : `Show ${hiddenBottleneckCount} more material${hiddenBottleneckCount === 1 ? '' : 's'} ▾`
                  }</button>`
                : ''
            }
          </div>
        </section>

        <section class="p-panel">
          <div class="p-panel-head">
            <h2 class="p-panel-title">Active Reminders</h2>
            <span class="p-badge mono ${dailyOpen + weeklyOpen === 0 ? 'p-badge-mint' : 'p-badge-amber'}">${
              dailyOpen + weeklyOpen === 0 ? 'All Caught Up' : `${doneRem}/${totalRem} Done · ${dailyOpen} Daily · ${weeklyOpen} Weekly`
            }</span>
          </div>
          <div class="p-bar p-rem-progress" aria-hidden="true"><span style="width:${remPct}%"></span></div>
          <div class="p-list" style="gap:14px;">
            ${
              dailyOpenItems.length
                ? `<div class="p-reminder-group">
                     <div class="p-row-sub">Daily</div>
                     <div class="p-reminder-chips">
                       ${dailyOpenItems
                         .map(
                           (c) => `
                           <button type="button" class="p-rem-chip" data-p-check="daily" data-p-cid="${esc(c.id)}" ${disabled} aria-pressed="false">
                             <span class="p-rem-dot" aria-hidden="true"></span>
                             <span>${esc(c.label)}</span>
                           </button>`
                         )
                         .join('')}
                     </div>
                   </div>`
                : ''
            }
            ${
              weeklyOpenItems.length
                ? `<div class="p-reminder-group">
                     <div class="p-row-sub">Weekly &amp; Endgame</div>
                     <div class="p-reminder-chips">
                       ${weeklyOpenItems
                         .map(
                           (c) => `
                           <button type="button" class="p-rem-chip" data-p-check="weekly" data-p-cid="${esc(c.id)}" ${disabled} aria-pressed="false">
                             <span class="p-rem-dot" aria-hidden="true"></span>
                             <span>${esc(c.label)}</span>
                           </button>`
                         )
                         .join('')}
                     </div>
                   </div>`
                : ''
            }
            ${
              !dailyOpenItems.length && !weeklyOpenItems.length
                ? '<div class="muted p-empty-note">All daily &amp; weekly reminders are caught up.</div>'
                : ''
            }
            ${
              completedRemItems.length
                ? `<details class="p-rem-done-collapse">
                     <summary class="p-dom-toggle mono">Completed (${completedRemItems.length}) ▾</summary>
                     <div class="p-reminder-chips p-rem-done-body">
                       ${completedRemItems
                         .map(
                           (c) => `
                           <button type="button" class="p-rem-chip is-done" data-p-check="${esc(c.group)}" data-p-cid="${esc(c.id)}" ${disabled} aria-pressed="true">
                             <span class="p-rem-dot" aria-hidden="true"></span>
                             <span>${esc(c.label)}</span>
                           </button>`
                         )
                         .join('')}
                     </div>
                   </details>`
                : ''
            }
          </div>
        </section>
      </div>

      <section class="p-panel">
        <div class="p-panel-head" style="flex-wrap:wrap;gap:10px;">
          <h2 class="p-panel-title">Today's Farming Schedule</h2>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            ${
              state.focusedTargetId
                ? `<button type="button" class="p-btn p-btn-ghost p-btn-xs mono" data-p-clear-focus>Filtered: ${esc(focusedTargetMeta?.name || state.focusedTargetId)} ×</button>`
                : ''
            }
            <span class="p-badge mono ${!isPreviewingOtherCycle && patchCal.isAllDomainsOpenSurge ? 'p-badge-mint' : ''}">${
              isPreviewingOtherCycle
                ? `Preview · ${esc(DOMAIN_CYCLES.find((c) => c.day === selectedCycleDay)?.label || selectedCycleDay)}`
                : `${enrichedDomains.filter((d) => d.matches.length).length} Queued Today`
            }</span>
          </div>
        </div>
        <div class="p-cycle-tabs" role="tablist" aria-label="Domain Rotation Cycle">
          ${DOMAIN_CYCLES.map((cyc) => {
            const isActive = selectedCycleDay === cyc.day;
            const isToday = todayCycleDay === cyc.day;
            return `<button type="button" role="tab" aria-selected="${isActive}" class="p-cycle-tab mono ${isActive ? 'is-active' : ''} ${isToday ? 'is-today' : ''}" data-p-cycle="${esc(cyc.day)}">${esc(cyc.label)}${isToday ? ' · Today' : ''}</button>`;
          }).join('')}
        </div>
        <div class="p-mat-list">
          ${(() => {
            if (!enrichedDomains.length) {
              return `<div class="muted p-empty-note">No domains match the focused target on ${esc(DOMAIN_CYCLES.find((c) => c.day === selectedCycleDay)?.label || selectedCycleDay)}.</div>`;
            }
            const renderDomRow = (dom, isTopPick = false) => `
              <div class="p-row p-dom-row ${dom.matches.length ? 'is-priority-dom' : ''}">
                <div class="p-dom-main">
                  <div class="p-dom-title-row">
                    <div class="p-row-title">${esc(dom.name)}</div>
                    ${isTopPick ? '<span class="p-dom-top-stamp mono">Top Pick</span>' : ''}
                  </div>
                  <div class="p-dom-rewards">${(dom.rewards || [])
                    .map(
                      (r) =>
                        `<span class="p-dom-reward-chip">${renderAssetIcon('materials', r.key, r.name, 'icon-xs')}<span>${esc(r.name)}</span></span>`
                    )
                    .join('')}</div>
                  ${
                    dom.matches.length
                      ? `<div class="p-dom-matches">${dom.matches
                          .map((m) => `<span class="p-badge p-badge-mint">${esc(m.badge)} ${esc(m.name)}</span>`)
                          .join('')}</div>`
                      : ''
                  }
                </div>
                <span class="p-badge">${esc(dom.domainType)}</span>
              </div>`;
            const allPriorityDoms = enrichedDomains.filter((d) => d.matches.length > 0);
            const otherDoms = enrichedDomains.filter((d) => d.matches.length === 0);
            if (!allPriorityDoms.length) {
              return (
                `<div class="p-dom-spotlight-note"><strong>${
                  isPreviewingOtherCycle
                    ? `No Queued Domains on ${esc(DOMAIN_CYCLES.find((c) => c.day === selectedCycleDay)?.label || selectedCycleDay)}`
                    : 'No Queued Domains Today'
                }</strong> — Good window for World Bosses, Blossom of Wealth, or Artifact runs.</div>` +
                (otherDoms.length
                  ? `<details class="p-dom-collapse">
                       <summary class="p-dom-toggle mono">Show ${otherDoms.length} open domain${otherDoms.length === 1 ? '' : 's'} ▾</summary>
                       <div class="p-dom-collapse-body">${otherDoms.map((d) => renderDomRow(d, false)).join('')}</div>
                     </details>`
                  : '')
              );
            }
            return (
              allPriorityDoms.map((d, idx) => renderDomRow(d, !isPreviewingOtherCycle && idx === 0)).join('') +
              (otherDoms.length
                ? `<details class="p-dom-collapse">
                     <summary class="p-dom-toggle mono">Other open domains (${otherDoms.length}) ▾</summary>
                     <div class="p-dom-collapse-body">${otherDoms.map((d) => renderDomRow(d, false)).join('')}</div>
                   </details>`
                : '')
            );
          })()}
        </div>
      </section>
    </div>
  `;

  container.querySelectorAll('[data-p-focus]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const k = btn.dataset.pFocus;
      state.focusedTargetId = state.focusedTargetId === k ? null : k;
      renderTodayView(container, account);
    });
  });
  container.querySelectorAll('[data-p-clear-focus]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.focusedTargetId = null;
      renderTodayView(container, account);
    });
  });
  container.querySelector('[data-p-toggle-bottlenecks]')?.addEventListener('click', () => {
    state.hudShowAllBottlenecks = !state.hudShowAllBottlenecks;
    renderTodayView(container, account);
  });
  container.querySelectorAll('[data-p-cycle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextDay = btn.dataset.pCycle;
      state.hudDomainCycle = nextDay === todayCycleDay ? null : nextDay;
      renderTodayView(container, account);
    });
  });

  document.getElementById('p-open-wish-planner')?.addEventListener('click', (ev) => {
    openWishPlannerModal(container, account, patchCal, ev.currentTarget);
  });

  // Live Resin Dispatch controls + 60s regen ticker
  const commitResinChange = async (nextOrig, nextCond, preserveRemainder, toastMsg) => {
    if (readOnly) return;
    const nowMs = Date.now();
    const liveBefore = calcLiveResinState(account.wallet, nowMs);
    const prevWallet = { ...(account.wallet || {}) };
    const clampedOrig = Math.max(0, Math.min(RESIN_CAP, Math.round(Number(nextOrig) || 0)));
    const clampedCond = Math.max(0, Math.min(CONDENSED_CAP, Math.round(Number(nextCond) || 0)));
    const anchorMs =
      preserveRemainder && !liveBefore.isCapped && clampedOrig < RESIN_CAP
        ? nowMs - liveBefore.remainderMs
        : nowMs;

    const nextWallet = {
      ...prevWallet,
      resin: clampedOrig,
      condensedResin: clampedCond,
      resinUpdatedAt: new Date(anchorMs).toISOString(),
      lastManualEditAt: new Date(nowMs).toISOString()
    };
    account.wallet = nextWallet;
    recordDataStamp('edit', 'RESIN');
    const savePromise = enqueueWalletSave(state.sessionUser, nextWallet);
    renderTodayView(container, account);
    try {
      await savePromise;
      syncResinSavingBadge(account);
      if (toastMsg) showToast(toastMsg);
    } catch (err) {
      if (account.wallet === nextWallet) {
        account.wallet = prevWallet;
        renderTodayView(container, account);
      } else {
        syncResinSavingBadge(account);
      }
      if (isSessionExpiredError(err)) {
        handleSessionExpired('Your session expired. Please sign in again.');
        return;
      }
      showToast('Couldn’t save Resin — reverted to previous count.', {
        isError: true,
        actionLabel: 'Retry',
        onAction: () => commitResinChange(nextOrig, nextCond, preserveRemainder, toastMsg)
      });
    }
  };

  container.querySelectorAll('[data-p-resin-act]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const live = calcLiveResinState(account.wallet);
      const act = btn.dataset.pResinAct;
      if (act === 'spend20' && live.current >= 20) {
        commitResinChange(live.current - 20, live.condensed, true, `Spent 20 Resin (${live.current - 20}/200)`);
      } else if (act === 'spend40' && live.current >= 40) {
        commitResinChange(live.current - 40, live.condensed, true, `Spent 40 Resin (${live.current - 40}/200)`);
      } else if (act === 'condense' && live.current >= CONDENSED_COST && live.condensed < CONDENSED_CAP) {
        commitResinChange(
          live.current - CONDENSED_COST,
          live.condensed + 1,
          true,
          `Condensed Resin crafted (${live.condensed + 1}/5)`
        );
      } else if (act === 'useCond' && live.condensed > 0) {
        commitResinChange(live.current, live.condensed - 1, true, `Spent 1 Condensed Resin (${live.condensed - 1}/5)`);
      }
    });
  });

  const resinEditBtn = document.getElementById('p-resin-edit-btn');
  const resinEditForm = document.getElementById('p-resin-edit-form');
  const resinActionRail = document.getElementById('p-resin-action-rail');
  const resinOrigInput = document.getElementById('p-resin-edit-orig');
  const resinCondInput = document.getElementById('p-resin-edit-cond');
  const resinCancelBtn = document.getElementById('p-resin-edit-cancel');
  if (resinEditBtn && resinEditForm && resinOrigInput && resinCondInput) {
    const closeResinEdit = (refocusBtn = false) => {
      resinEditForm.hidden = true;
      if (resinActionRail) resinActionRail.hidden = false;
      resinEditBtn.setAttribute('aria-expanded', 'false');
      if (refocusBtn) resinEditBtn.focus();
    };
    resinEditBtn.addEventListener('click', () => {
      const live = calcLiveResinState(account.wallet);
      resinOrigInput.value = String(live.current);
      resinCondInput.value = String(live.condensed);
      resinEditForm.hidden = false;
      if (resinActionRail) resinActionRail.hidden = true;
      resinEditBtn.setAttribute('aria-expanded', 'true');
      resinOrigInput.focus();
      resinOrigInput.select();
    });
    resinCancelBtn?.addEventListener('click', () => closeResinEdit(true));
    resinEditForm.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        closeResinEdit(true);
      }
    });
    resinEditForm.addEventListener('submit', (ev) => {
      ev.preventDefault();
      commitResinChange(
        resinOrigInput.value,
        resinCondInput.value,
        false,
        `Resin set to ${Math.max(0, Math.min(RESIN_CAP, Math.round(Number(resinOrigInput.value) || 0)))}/200`
      );
    });
  }

  clearResinTicker();
  resinTickerId = setInterval(() => {
    if (state.activeTab !== 'hud') {
      clearResinTicker();
      return;
    }
    const form = document.getElementById('p-resin-edit-form');
    if (form && !form.hidden) return;
    const live = calcLiveResinState(account.wallet);
    const valEl = document.getElementById('p-resin-current');
    const regenEl = document.getElementById('p-resin-regen');
    const fillEl = document.getElementById('p-resin-fill');
    const progEl = container.querySelector('[data-resin-progress]');
    if (valEl) {
      valEl.innerHTML = `${live.current}<span class="p-resin-cap">/200</span>`;
      valEl.classList.toggle('text-amber', live.isCapped);
      valEl.classList.toggle('text-cyan', !live.isCapped);
    }
    if (regenEl) {
      if (walletSavePending > 0) {
        regenEl.textContent = 'SAVING…';
        regenEl.classList.remove('p-badge-coral');
        regenEl.classList.add('p-badge-amber');
      } else {
        regenEl.textContent = live.regenLabel;
        regenEl.classList.remove('p-badge-amber');
        regenEl.classList.toggle('p-badge-coral', live.isCapped);
      }
    }
    if (fillEl) {
      fillEl.style.width = `${live.pct}%`;
      fillEl.classList.toggle('is-capped', live.isCapped);
    }
    if (progEl) progEl.setAttribute('aria-valuenow', String(live.current));
    if (!readOnly) {
      const b20 = container.querySelector('[data-p-resin-act="spend20"]');
      const b40 = container.querySelector('[data-p-resin-act="spend40"]');
      const bCond = container.querySelector('[data-p-resin-act="condense"]');
      if (b20) b20.disabled = live.current < 20;
      if (b40) b40.disabled = live.current < 40;
      if (bCond) bCond.disabled = live.current < CONDENSED_COST || live.condensed >= CONDENSED_CAP;
    }
  }, 60_000);
  const moraEditBtn = document.getElementById('p-hud-edit-mora');
  const moraForm = document.getElementById('p-hud-mora-form');
  const moraReadout = document.getElementById('p-hud-mora-readout');
  const moraInput = document.getElementById('p-hud-mora-input');
  const moraPreview = document.getElementById('p-hud-mora-preview');
  const moraCancel = document.getElementById('p-hud-mora-cancel');
  const commitMoraChange = async (nextMora) => {
    if (readOnly) return;
    const clamped = Math.max(0, Math.min(999_999_999, Math.round(Number(nextMora) || 0)));
    const prevWallet = { ...(account.wallet || {}) };
    const prevInvMora =
      account.inventory && typeof account.inventory.Mora === 'object'
        ? { ...account.inventory.Mora }
        : account.inventory?.Mora;
    const hadInvMora = Boolean(account.inventory && 'Mora' in account.inventory);

    const nextWallet = {
      ...prevWallet,
      mora: clamped,
      lastManualEditAt: new Date().toISOString()
    };
    account.wallet = nextWallet;
    if (!account.inventory) account.inventory = {};
    account.inventory.Mora = { ...(typeof prevInvMora === 'object' && prevInvMora ? prevInvMora : {}), count: clamped };
    recordDataStamp('edit', 'MORA');
    const savePromise = enqueueWalletSave(state.sessionUser, nextWallet);
    renderTodayView(container, account);
    try {
      await savePromise;
      syncResinSavingBadge(account);
      showToast(`Bag Mora updated to ${clamped.toLocaleString()}`);
    } catch (err) {
      if (account.wallet === nextWallet) {
        account.wallet = prevWallet;
        if (account.inventory) {
          if (hadInvMora) account.inventory.Mora = prevInvMora;
          else delete account.inventory.Mora;
        }
        renderTodayView(container, account);
      } else {
        syncResinSavingBadge(account);
      }
      if (isSessionExpiredError(err)) {
        handleSessionExpired('Your session expired. Please sign in again.');
        return;
      }
      showToast('Couldn’t save Bag Mora — reverted to previous balance.', {
        isError: true,
        actionLabel: 'Retry',
        onAction: () => commitMoraChange(clamped)
      });
    }
  };
  if (moraEditBtn && moraForm && moraInput) {
    const closeMoraForm = (refocusBtn = false) => {
      moraForm.hidden = true;
      if (moraReadout) moraReadout.hidden = false;
      moraEditBtn.setAttribute('aria-expanded', 'false');
      if (refocusBtn) moraEditBtn.focus();
    };
    moraEditBtn.addEventListener('click', () => {
      moraForm.hidden = false;
      if (moraReadout) moraReadout.hidden = true;
      moraEditBtn.setAttribute('aria-expanded', 'true');
      if (moraPreview) moraPreview.textContent = `= ${formatCompact(Math.max(0, Number(moraInput.value || 0)))}`;
      moraInput.focus();
      moraInput.select();
    });
    moraInput.addEventListener('input', () => {
      if (moraPreview) {
        const val = Math.max(0, Math.round(Number(moraInput.value || 0)));
        moraPreview.textContent = `= ${formatCompact(val)}`;
      }
    });
    moraCancel?.addEventListener('click', () => closeMoraForm(true));
    moraForm.addEventListener('keydown', (ev) => {
      if (ev.key === 'Escape') {
        ev.preventDefault();
        closeMoraForm(true);
      }
    });
    moraForm.addEventListener('submit', (e) => {
      e.preventDefault();
      commitMoraChange(moraInput.value);
    });
  }
  container.querySelector('[data-p-goto-prefarm]')?.addEventListener('click', () => {
    setActiveTab('prefarm');
  });
  container.querySelector('[data-p-goto-vault]')?.addEventListener('click', () => {
    state.vaultCategory = 'All';
    state.vaultSearch = "Hero's Wit";
    setActiveTab('vault');
  });
  container.querySelectorAll('[data-p-open-import]').forEach((btn) => {
    btn.addEventListener('click', () => document.getElementById('proto-open-import')?.click());
  });
  container.querySelectorAll('[data-p-jump-mat]').forEach((row) => {
    row.addEventListener('click', () => {
      state.vaultCategory = 'All';
      state.vaultSearch = row.dataset.pJumpMat;
      setActiveTab('vault');
    });
  });
  const reminderInFlight = new Set();
  const commitReminderToggle = async (group, id) => {
    if (readOnly) return;
    const key = `${group}:${id}`;
    if (reminderInFlight.has(key)) return;
    const list = account.checklist?.[group] || [];
    const item = list.find((x) => x.id === id);
    if (!item) return;
    reminderInFlight.add(key);
    const prevDone = Boolean(item.done);
    item.done = !prevDone;
    renderTodayView(container, account);
    pulseReminderChip(container, group, id);
    try {
      if (!state.isPreviewDemo) {
        await saveAccountSection(state.sessionUser, 'checklist', account.checklist);
      }
    } catch (err) {
      item.done = prevDone;
      renderTodayView(container, account);
      if (isSessionExpiredError(err)) {
        handleSessionExpired('Your session expired. Please sign in again.');
        return;
      }
      showToast('Couldn’t save reminder — reverted.', {
        isError: true,
        actionLabel: 'Retry',
        onAction: () => commitReminderToggle(group, id)
      });
    } finally {
      reminderInFlight.delete(key);
    }
  };
  container.querySelectorAll('[data-p-check]').forEach((btn) => {
    btn.addEventListener('click', () => {
      commitReminderToggle(btn.dataset.pCheck, btn.dataset.pCid);
    });
  });
}

/* ---------- View 2: Kinetic Prefarm Queue Deck ---------- */
function runPrefarmTransition(fn) {
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
  if (!reduced && typeof document.startViewTransition === 'function') {
    document.startViewTransition(() => fn());
  } else {
    fn();
  }
}

function openWishPlannerModal(todayContainer, account, patchCal, triggerEl) {
  const ro = isReadOnly();
  const baseWallet = account.wallet || {};
  const initProj = calcWishGoalProjection(baseWallet, { daysRemaining: patchCal.daysToNextPhase });
  const savedPullQueue = Array.isArray(baseWallet.wishGoal?.pullQueue)
    ? baseWallet.wishGoal.pullQueue.map((item) => ({ ...item }))
    : [];
  const initialDraft = {
    pullGoal: initProj.pullGoal || 'C0R1',
    pullTiming: baseWallet.wishGoal?.pullTiming === 'day1' ? 'day1' : 'end',
    pullQueue: savedPullQueue.map((item) => ({ ...item })),
    primogems: initProj.primogems,
    intertwinedFates: initProj.intertwinedFates,
    acquaintFates: Math.max(0, Math.floor(Number(baseWallet.acquaintFates ?? 0))),
    welkinDaysLeft: initProj.welkinDaysLeft,
    hasBattlePass: initProj.hasBattlePass,
    bpLevel: initProj.bpLevel,
    charPity: initProj.charPity,
    charGuaranteed: initProj.charGuaranteed,
    weaponPity: initProj.weaponPity,
    weaponFatePoints: initProj.weaponFatePoints
  };
  const draft = { ...initialDraft, pullQueue: initialDraft.pullQueue.map((item) => ({ ...item })) };
  let simulateWelkin = false;

  const backdrop = document.createElement('div');
  backdrop.className = 'p-modal-backdrop';
  backdrop.innerHTML = `
    <div class="p-modal p-wish-modal" role="dialog" aria-modal="true" aria-labelledby="p-wish-title">
      <div class="p-modal-head p-wish-head">
        <div class="p-wish-head-left">
          <div class="p-wish-title-row">
            <h2 id="p-wish-title" class="p-wish-title">Wish &amp; Pity Breakdown</h2>
            ${ro ? '<span class="p-badge p-badge-amber mono">Read-Only</span>' : ''}
          </div>
          <div class="p-wish-sub mono">Target: ${esc(patchCal.nextPatchTitle || patchCal.nextLabel)} · ${esc(patchCal.nextPhaseDateShort)} (${initProj.daysRemaining}d)</div>
        </div>
        <div class="p-wish-head-right">
          <div class="p-wish-goal-bar" role="group" aria-label="Pull Goal">
            ${['C0', 'C0R1', 'C2R1', 'R1']
              .map(
                (g) =>
                  `<button type="button" class="p-wish-goal-btn mono ${draft.pullGoal === g ? 'active' : ''}" data-pw-goal="${g}" aria-pressed="${draft.pullGoal === g}">${g}</button>`
              )
              .join('')}
          </div>
          <button type="button" class="p-btn p-btn-ghost p-btn-sm" data-wish-close aria-label="Close">Close</button>
        </div>
      </div>

      <form id="p-wish-form" class="p-wish-form" novalidate>
        <div class="p-modal-body p-wish-body">
          <section class="p-wish-section">
            <div class="p-wish-sec-head">
              <h3 class="p-wish-sec-title">Liquid Stash &amp; Income</h3>
              <strong class="mono text-gold p-wish-total" id="p-wish-liquid-total" aria-live="polite"></strong>
            </div>

            <div class="p-wish-input-grid">
              <label class="proto-field">
                <span>Primogems</span>
                <input id="pw-primos" type="number" min="0" max="9999999" step="1" class="mono" value="${draft.primogems}" ${ro ? 'disabled' : ''} />
              </label>
              <label class="proto-field">
                <span>Intertwined Fates</span>
                <input id="pw-fates" type="number" min="0" max="99999" step="1" class="mono" value="${draft.intertwinedFates}" ${ro ? 'disabled' : ''} />
              </label>
              <label class="proto-field">
                <span>Welkin Days</span>
                <input id="pw-welkin" type="number" min="0" max="180" step="1" class="mono" value="${draft.welkinDaysLeft}" ${ro ? 'disabled' : ''} />
              </label>
              <div class="proto-field p-wish-bp-field">
                <label for="pw-bplvl">BP Level (1–50)</label>
                <div class="p-wish-bp-row">
                  <input id="pw-bplvl" type="number" min="1" max="50" step="1" class="mono" value="${draft.bpLevel}" ${ro || !draft.hasBattlePass ? 'disabled' : ''} />
                  <label class="p-wish-check mono" title="Paid Gnostic Hymn gives 1 Fate at Lv. 10/20/30/40 and 680 Primos at Lv. 50">
                    <input id="pw-bp" type="checkbox" ${draft.hasBattlePass ? 'checked' : ''} ${ro ? 'disabled' : ''} />
                    <span>Hymn</span>
                  </label>
                </div>
              </div>
            </div>

            <div class="p-wish-ledger-bar">
              <div id="p-wish-income-line" class="p-wish-income-strip mono"></div>
              <label class="p-wish-std-field mono">
                <span>Standard (Acquaint)</span>
                <input id="pw-acquaint" type="number" min="0" max="99999" step="1" class="p-input mono" value="${draft.acquaintFates}" ${ro ? 'disabled' : ''} aria-label="Acquaint Fates (Standard Banner)" />
              </label>
            </div>
            <div class="p-wish-scope-note">Baseline only — excludes Events, Spiral Abyss, Imaginarium Theater, Stygian Onslaught &amp; Starglitter.</div>
          </section>

          <section id="pw-tracks-wrap" class="p-wish-tracks">
            <div id="pw-char-track" class="p-wish-track">
              <div class="p-wish-sec-head">
                <h3 class="p-wish-sec-title">Character Banner</h3>
                <span id="pw-char-badge" class="p-badge mono"></span>
              </div>
              <div class="p-wish-ruler-wrap">
                <div id="pw-char-ruler" class="p-wish-ruler" role="progressbar" aria-label="Character Banner Pity" aria-valuemin="0" aria-valuemax="90" aria-valuenow="${draft.charPity}">
                  <div id="pw-char-fill" class="p-wish-ruler-fill"></div>
                  <span class="p-wish-soft-mark" style="left:82.2%;" aria-hidden="true"></span>
                </div>
                <div class="p-wish-ruler-scale mono" aria-hidden="true">
                  <span>0</span><span>74 soft</span><span>90 hard</span>
                </div>
              </div>
              <div class="p-wish-track-controls">
                <label class="proto-field p-wish-pity-field">
                  <span>Pity (0–89)</span>
                  <input id="pw-cp" type="number" min="0" max="89" step="1" class="mono" value="${draft.charPity}" ${ro ? 'disabled' : ''} />
                </label>
                <div class="proto-field" style="flex:1;">
                  <span>Next 5★ Status</span>
                  <div class="p-wish-seg" role="group" aria-label="Character Banner Guarantee">
                    <button type="button" class="p-wish-seg-btn mono ${!draft.charGuaranteed ? 'active' : ''}" data-pw-cg="0" aria-pressed="${!draft.charGuaranteed}" ${ro ? 'disabled' : ''}>50 / 50</button>
                    <button type="button" class="p-wish-seg-btn mono ${draft.charGuaranteed ? 'active' : ''}" data-pw-cg="1" aria-pressed="${draft.charGuaranteed}" ${ro ? 'disabled' : ''}>Guaranteed</button>
                  </div>
                </div>
              </div>
              <div id="pw-char-readout" class="p-wish-rows"></div>
            </div>

            <div id="pw-wep-track" class="p-wish-track">
              <div id="pw-wep-collapsed" class="p-wish-wep-collapsed" hidden>
                <button type="button" id="pw-wep-expand-btn" class="p-wish-wep-toggle mono" aria-expanded="false">
                  <span>Weapon Banner</span>
                  <span id="pw-wep-summary-mini" class="p-wish-wep-mini"></span>
                  <span>Show ▾</span>
                </button>
              </div>
              <div id="pw-wep-full" class="p-wish-wep-full">
                <div class="p-wish-sec-head">
                  <h3 class="p-wish-sec-title">Weapon Banner</h3>
                  <span id="pw-wep-badge" class="p-badge mono"></span>
                </div>
                <div class="p-wish-ruler-wrap">
                  <div id="pw-wep-ruler" class="p-wish-ruler" role="progressbar" aria-label="Weapon Banner Pity" aria-valuemin="0" aria-valuemax="80" aria-valuenow="${draft.weaponPity}">
                    <div id="pw-wep-fill" class="p-wish-ruler-fill"></div>
                    <span class="p-wish-soft-mark" style="left:78.75%;" aria-hidden="true"></span>
                  </div>
                  <div class="p-wish-ruler-scale mono" aria-hidden="true">
                    <span>0</span><span>63 soft</span><span>80 hard</span>
                  </div>
                </div>
                <div class="p-wish-track-controls">
                  <label class="proto-field p-wish-pity-field">
                    <span>Pity (0–79)</span>
                    <input id="pw-wp" type="number" min="0" max="79" step="1" class="mono" value="${draft.weaponPity}" ${ro ? 'disabled' : ''} />
                  </label>
                  <div class="proto-field" style="flex:1;">
                    <span>Epitomized Path</span>
                    <div class="p-wish-seg" role="group" aria-label="Weapon Banner Fate Points">
                      <button type="button" class="p-wish-seg-btn mono ${draft.weaponFatePoints === 0 ? 'active' : ''}" data-pw-fp="0" aria-pressed="${draft.weaponFatePoints === 0}" ${ro ? 'disabled' : ''}>0 Fate Pts</button>
                      <button type="button" class="p-wish-seg-btn mono ${draft.weaponFatePoints >= 1 ? 'active' : ''}" data-pw-fp="1" aria-pressed="${draft.weaponFatePoints >= 1}" ${ro ? 'disabled' : ''}>1 Fate Pt (Guar.)</button>
                    </div>
                  </div>
                </div>
                <div id="pw-fp-warn" class="p-wish-fp-warn" hidden>
                  Epitomized Path Fate Points reset to 0 when the banner rotates — only count 1 Fate Pt if pulling on the current banner.
                </div>
                <div id="pw-wep-readout" class="p-wish-rows"></div>
              </div>
            </div>
          </section>

          <section class="p-wish-section p-wish-queue-sec">
            <div class="p-wish-sec-head">
              <div>
                <h3 class="p-wish-sec-title">Multi-Phase Pull Queue</h3>
                <div class="p-wish-scope-note">Plan ordered targets across 7.3 P1, 7.3 P2 &amp; 7.4+ (includes monthly +5 Shop Fates).</div>
              </div>
              <div class="p-wish-queue-controls">
                <div class="p-wish-goal-bar" role="group" aria-label="Pull Timing">
                  <button type="button" class="p-wish-goal-btn mono ${draft.pullTiming === 'day1' ? 'active' : ''}" data-pw-timing="day1" aria-pressed="${draft.pullTiming === 'day1'}">Day 1</button>
                  <button type="button" class="p-wish-goal-btn mono ${draft.pullTiming === 'end' ? 'active' : ''}" data-pw-timing="end" aria-pressed="${draft.pullTiming === 'end'}">Last Day</button>
                </div>
                <button type="button" id="pw-sim-welkin" class="p-wish-goal-btn p-wish-welkin-sim mono" aria-pressed="false" hidden>+ Simulate Welkin</button>
              </div>
            </div>

            <div id="pw-pq-warnings" class="p-wish-pq-warnings" hidden></div>
            <div id="pw-pq-list" class="p-wish-pq-list"></div>

            ${
              !ro
                ? `<div class="p-wish-pq-add">
                     <input type="text" id="pw-pq-name" list="pw-pq-presets" class="p-input" placeholder="Character or Weapon (e.g. Anastasya, Varka, Tsaritsa)" aria-label="Pull target name" />
                     <datalist id="pw-pq-presets">
                       <option value="Anastasya"></option>
                       <option value="Danica"></option>
                       <option value="Anastasya Sig"></option>
                       <option value="Danica Sig"></option>
                       <option value="Varka"></option>
                       <option value="Nicole"></option>
                       <option value="Varka Sig"></option>
                       <option value="Nicole Sig"></option>
                       <option value="Tsaritsa"></option>
                     </datalist>
                     <select id="pw-pq-tier" class="p-input mono" aria-label="Target tier">
                       <option value="character:C0">C0</option>
                       <option value="character:C1">C1</option>
                       <option value="character:C2">C2</option>
                       <option value="character:C3">C3</option>
                       <option value="character:C6">C6</option>
                       <option value="weapon:R1">R1 (Sig)</option>
                       <option value="weapon:R5">R5 (Sig)</option>
                     </select>
                     <select id="pw-pq-phase" class="p-input mono" aria-label="Banner phase">
                       ${PULL_PHASE_OPTIONS.map((p) => `<option value="${p.id}">${esc(p.short)}</option>`).join('')}
                     </select>
                     <label id="pw-pq-cofeat-wrap" class="p-wish-check mono" hidden title="Check if losing the 1st 5★ to the co-featured weapon is useful for your account">
                       <input type="checkbox" id="pw-pq-cofeat" />
                       <span>Co-featured useful</span>
                     </label>
                     <button type="button" id="pw-pq-add-btn" class="p-btn p-btn-outline p-btn-xs mono">+ Add</button>
                   </div>`
                : ''
            }
          </section>
        </div>

        <div class="p-wish-foot">
          <div id="pw-combined-verdict" class="p-wish-verdict" aria-live="polite"></div>
          ${
            !ro
              ? `<div class="p-wish-foot-actions">
                   <button type="button" id="pw-reset-btn" class="p-btn p-btn-ghost p-btn-sm" hidden>Reset</button>
                   <button type="button" class="p-btn p-btn-outline p-btn-sm" data-wish-close>Cancel</button>
                   <button type="submit" id="pw-save-btn" class="p-btn p-btn-primary p-btn-sm">Save Wish Plan</button>
                 </div>`
              : ''
          }
        </div>
      </form>
    </div>
  `;
  document.body.appendChild(backdrop);

  const modalEl = backdrop.querySelector('.p-wish-modal');
  let isDirty = false;
  let escWarned = false;
  let wepManuallyExpanded = false;

  const markDirty = () => {
    isDirty = true;
    escWarned = false;
    const resetBtn = backdrop.querySelector('#pw-reset-btn');
    if (resetBtn) resetBtn.hidden = false;
  };

  const computeLive = () => {
    const tempWallet = {
      ...baseWallet,
      primogems: draft.primogems,
      intertwinedFates: draft.intertwinedFates,
      acquaintFates: draft.acquaintFates,
      wishGoal: {
        ...(baseWallet.wishGoal || {}),
        pullGoal: draft.pullGoal,
        daysRemaining: patchCal.daysToNextPhase,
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
    const p = calcWishGoalProjection(tempWallet, { daysRemaining: patchCal.daysToNextPhase });
    const liquid = p.projectedLiquidPulls;
    const gs = p.goalSummary;

    backdrop.querySelector('#p-wish-liquid-total').textContent = `${liquid.toLocaleString()} limited pulls`;
    const bpText = !p.hasBattlePass
      ? 'Hymn off'
      : p.bpLevel >= 50
        ? 'Hymn Lv.50 (complete)'
        : `Hymn Lv.${p.bpLevel} (+${p.remainingBpFates} Fate, +${p.remainingBpPrimos})`;
    const welkinText = p.activeWelkinDays > 0 ? `Welkin ${p.activeWelkinDays}d (+${p.welkinPrimos.toLocaleString()})` : 'Welkin 0d';
    backdrop.querySelector('#p-wish-income-line').innerHTML = `
      <span>Stash <strong>${p.currentPulls}</strong></span>
      <span>·</span>
      <span>Commissions (${p.daysRemaining}d) <strong>+${p.commPrimos.toLocaleString()}</strong></span>
      <span>·</span>
      <span>${esc(welkinText)}</span>
      <span>·</span>
      <span>${esc(bpText)}</span>
    `;

    // Character ruler & readout
    const ct = p.charTrack;
    const charPct = Math.min(100, Math.round((ct.pity / 90) * 100));
    const charFill = backdrop.querySelector('#pw-char-fill');
    const charRuler = backdrop.querySelector('#pw-char-ruler');
    if (charFill) {
      charFill.style.width = `${charPct}%`;
      charFill.classList.toggle('is-soft', ct.pity >= 74);
    }
    if (charRuler) charRuler.setAttribute('aria-valuenow', String(ct.pity));

    const charTrackEl = backdrop.querySelector('#pw-char-track');
    if (charTrackEl) charTrackEl.classList.toggle('is-dimmed', draft.pullGoal === 'R1');

    const cBadge = backdrop.querySelector('#pw-char-badge');
    if (ct.canGuaranteeC0) {
      cBadge.className = 'p-badge p-badge-mint mono';
      cBadge.textContent = 'C0 Guaranteed ✓';
    } else if (ct.canReachNextSoft) {
      cBadge.className = 'p-badge p-badge-amber mono';
      cBadge.textContent = `50/50 · ${ct.toGuaranteedC0Hard - liquid} short`;
    } else {
      cBadge.className = 'p-badge p-badge-coral mono';
      cBadge.textContent = `${ct.toGuaranteedC0Hard - liquid} short`;
    }
    backdrop.querySelector('#pw-char-readout').innerHTML = `
      <div class="p-wish-row"><span>Next 5★ (soft ~77 / hard 90)</span><strong class="mono">${ct.toNextSoft} / ${ct.toNextHard} pulls</strong></div>
      <div class="p-wish-row"><span>Guaranteed C0 (soft / hard)</span><strong class="mono ${ct.canGuaranteeC0 ? 'text-mint' : 'text-gold'}">${ct.toGuaranteedC0Soft} / ${ct.toGuaranteedC0Hard} pulls</strong></div>
      <div class="p-wish-row"><span>Leftover after C0 (hard)</span><strong class="mono ${ct.leftoverAfterC0Hard >= 0 ? 'text-mint' : 'text-coral'}">${ct.leftoverAfterC0Hard >= 0 ? `+${ct.leftoverAfterC0Hard}` : ct.leftoverAfterC0Hard} pulls</strong></div>
    `;

    // Weapon collapse for C0-only goal
    const collapseWep = draft.pullGoal === 'C0' && !wepManuallyExpanded;
    const tracksWrap = backdrop.querySelector('#pw-tracks-wrap');
    const wepCollapsed = backdrop.querySelector('#pw-wep-collapsed');
    const wepFull = backdrop.querySelector('#pw-wep-full');
    if (tracksWrap) tracksWrap.classList.toggle('is-single-track', collapseWep);
    if (wepCollapsed) wepCollapsed.hidden = !collapseWep;
    if (wepFull) wepFull.hidden = collapseWep;
    const wepMini = backdrop.querySelector('#pw-wep-summary-mini');
    if (wepMini) wepMini.textContent = `Pity ${draft.weaponPity}/80 · ${draft.weaponFatePoints} Fate Pt${draft.weaponFatePoints === 1 ? '' : 's'}`;

    // Weapon ruler & readout
    const wt = p.weaponTrack;
    const wepPct = Math.min(100, Math.round((wt.pity / 80) * 100));
    const wepFill = backdrop.querySelector('#pw-wep-fill');
    const wepRuler = backdrop.querySelector('#pw-wep-ruler');
    if (wepFill) {
      wepFill.style.width = `${wepPct}%`;
      wepFill.classList.toggle('is-soft', wt.pity >= 63);
    }
    if (wepRuler) wepRuler.setAttribute('aria-valuenow', String(wt.pity));

    const fpWarn = backdrop.querySelector('#pw-fp-warn');
    if (fpWarn) fpWarn.hidden = !(draft.weaponFatePoints >= 1 && p.daysRemaining > 0);

    const wBadge = backdrop.querySelector('#pw-wep-badge');
    if (wt.canGuaranteeR1Solo) {
      wBadge.className = 'p-badge p-badge-mint mono';
      wBadge.textContent = 'R1 Covered ✓';
    } else if (wt.canReachNextSoft) {
      wBadge.className = 'p-badge p-badge-amber mono';
      wBadge.textContent = `1st 5★ · ${wt.toGuaranteedR1Hard - liquid} short`;
    } else {
      wBadge.className = 'p-badge p-badge-coral mono';
      wBadge.textContent = `${wt.toGuaranteedR1Hard - liquid} short`;
    }
    backdrop.querySelector('#pw-wep-readout').innerHTML = `
      <div class="p-wish-row"><span>Next 5★ (soft ~66 / hard 80)</span><strong class="mono">${wt.toNextSoft} / ${wt.toNextHard} pulls</strong></div>
      <div class="p-wish-row"><span>Guaranteed R1 (soft / hard)</span><strong class="mono ${wt.canGuaranteeR1Solo ? 'text-mint' : 'text-gold'}">${wt.toGuaranteedR1Soft} / ${wt.toGuaranteedR1Hard} pulls</strong></div>
      <div class="p-wish-row"><span>Leftover for R1 after C0</span><strong class="mono ${ct.leftoverAfterC0Hard >= wt.toGuaranteedR1Hard ? 'text-mint' : 'text-amber'}">${Math.max(0, ct.leftoverAfterC0Hard)} / ${wt.toGuaranteedR1Hard} pulls</strong></div>
    `;

    // Multi-Phase Pull Queue Waterfall
    const pq = calcPullQueueWaterfall(tempWallet, draft.pullQueue, {
      baseDaysToNext: patchCal.daysToNextPhase,
      timing: draft.pullTiming,
      simulateWelkin
    });

    const simWelkinBtn = backdrop.querySelector('#pw-sim-welkin');
    if (simWelkinBtn) {
      const showSim = draft.welkinDaysLeft === 0;
      simWelkinBtn.hidden = !showSim;
      if (showSim) {
        simWelkinBtn.classList.toggle('active', simulateWelkin);
        simWelkinBtn.setAttribute('aria-pressed', String(simulateWelkin));
        simWelkinBtn.textContent = simulateWelkin
          ? `Welkin +${pq.welkinBonusIfAdded} pulls ✓`
          : `+ Welkin (+${pq.welkinBonusIfAdded} pulls)`;
      }
    }

    const warnEl = backdrop.querySelector('#pw-pq-warnings');
    if (warnEl) {
      if (pq.orderWarnings.length) {
        warnEl.hidden = false;
        warnEl.innerHTML = pq.orderWarnings
          .map((w) => `<div class="p-wish-fp-warn">${esc(w.message)}</div>`)
          .join('');
      } else {
        warnEl.hidden = true;
        warnEl.innerHTML = '';
      }
    }

    const pqListEl = backdrop.querySelector('#pw-pq-list');
    if (pqListEl) {
      if (!pq.steps.length) {
        pqListEl.innerHTML = `
          <div class="p-wish-pq-empty">
            <span class="muted">No multi-banner steps queued yet — add targets below or start with a 7.3 preset:</span>
            ${
              !ro
                ? `<div class="p-wish-pq-quick">
                     <button type="button" class="p-btn p-btn-ghost p-btn-xs mono" data-pw-preset="p1">+ Anastasya &amp; Danica (7.3 P1)</button>
                     <button type="button" class="p-btn p-btn-ghost p-btn-xs mono" data-pw-preset="p2">+ Varka &amp; Nicole (7.3 P2)</button>
                   </div>`
                : ''
            }
          </div>`;
      } else {
        pqListEl.innerHTML = pq.steps
          .map((st, idx) => {
            const stTone = st.status === 'safe' ? 'p-badge-mint' : st.status === 'soft' ? 'p-badge-amber' : 'p-badge-coral';
            const stLabel =
              st.status === 'safe'
                ? `+${st.leftAfterHard} left`
                : st.status === 'soft'
                  ? `Soft OK · ${Math.abs(st.leftAfterHard)} shy hard`
                  : `${Math.abs(st.leftAfterSoft)} short soft`;
            const wepBranchNote =
              st.kind === 'weapon'
                ? `<span class="p-wish-pq-branch mono">Win 1st: ${st.win1stSoft}/${st.win1stHard}${st.coFeaturedUseful ? ' · Co-featured → Contingency' : ''}</span>`
                : '';
            return `
              <div class="p-wish-pq-row">
                <div class="p-wish-pq-main">
                  <span class="p-wish-pq-idx mono">#${idx + 1}</span>
                  <strong class="p-wish-pq-name">${esc(st.label)}</strong>
                  <span class="p-badge mono">${esc(st.target)}</span>
                  <span class="p-badge mono">${esc(st.phaseShort)} · ${st.daysUntil}d</span>
                  ${wepBranchNote}
                </div>
                <div class="p-wish-pq-right">
                  <span class="p-wish-pq-cost mono">${st.costSoft}/${st.costHard}</span>
                  <span class="p-badge mono ${stTone}">${esc(stLabel)}</span>
                  ${
                    !ro
                      ? `<div class="p-wish-pq-ops">
                           <button type="button" class="p-wish-op-btn mono" data-pq-up="${idx}" ${idx === 0 ? 'disabled' : ''} aria-label="Move ${esc(st.label)} up">↑</button>
                           <button type="button" class="p-wish-op-btn mono" data-pq-down="${idx}" ${idx === pq.steps.length - 1 ? 'disabled' : ''} aria-label="Move ${esc(st.label)} down">↓</button>
                           <button type="button" class="p-wish-op-btn mono" data-pq-del="${idx}" aria-label="Remove ${esc(st.label)}">×</button>
                         </div>`
                      : ''
                  }
                </div>
              </div>`;
          })
          .join('');
      }
    }

    // Compact solid-ink verdict stamp + crisp 1-line numeral readout
    const verdictEl = backdrop.querySelector('#pw-combined-verdict');
    let stampText = '';
    let stampCls = 'is-mint';
    let detailHtml = '';
    if (pq.steps.length > 0) {
      if (pq.finalLeftHard >= 0) {
        stampText = 'QUEUE SAFE';
        stampCls = 'is-mint';
        detailHtml = `<span class="mono"><strong>${pq.finalLiquid}</strong> pulls by ${pq.finalDays}d vs. <strong>${pq.totalCostHard}</strong> hard · <strong class="text-mint">+${pq.finalLeftHard} buffer</strong></span>`;
      } else if (pq.finalLeftSoft >= 0) {
        stampText = 'QUEUE SOFT PITY';
        stampCls = 'is-amber';
        detailHtml = `<span class="mono"><strong>${pq.finalLiquid}</strong> pulls covers soft (<strong>${pq.totalCostSoft}</strong>) · <strong>${Math.abs(pq.finalLeftHard)}</strong> shy of hard (${pq.totalCostHard})</span>`;
      } else {
        stampText = 'QUEUE SHORT';
        stampCls = 'is-coral';
        detailHtml = `<span class="mono"><strong>${pq.finalLiquid}</strong> pulls by ${pq.finalDays}d vs. <strong>${pq.totalCostSoft}</strong> soft / <strong>${pq.totalCostHard}</strong> hard · <strong class="text-coral">${Math.abs(pq.finalLeftSoft)}</strong> short</span>`;
      }
    } else if (gs.canGuaranteeHard) {
      stampText = `${gs.label} SAFE`;
      stampCls = 'is-mint';
      detailHtml = `<span class="mono"><strong>${liquid}</strong> pulls vs. <strong>${gs.needHard}</strong> hard pity · <strong class="text-mint">+${gs.bufferHard} buffer</strong></span>`;
    } else if (gs.canReachSoft) {
      stampText = `${gs.label} SOFT PITY`;
      stampCls = 'is-amber';
      detailHtml = `<span class="mono"><strong>${liquid}</strong> pulls covers soft pity (<strong>${gs.needSoft}</strong>) · <strong>${gs.shortHard}</strong> shy of worst-case (${gs.needHard})</span>`;
    } else if (draft.pullGoal === 'C0R1' && ct.canGuaranteeC0) {
      stampText = 'C0 SAFE · R1 SHORT';
      stampCls = 'is-amber';
      detailHtml = `<span class="mono"><strong>${Math.max(0, ct.leftoverAfterC0Hard)}</strong> pulls left for R1 after C0 (need <strong>${wt.toGuaranteedR1Soft}</strong> soft / <strong>${wt.toGuaranteedR1Hard}</strong> hard)</span>`;
    } else {
      stampText = `${gs.label} SHORT`;
      stampCls = 'is-coral';
      detailHtml = `<span class="mono"><strong>${liquid}</strong> pulls vs. <strong>${gs.needSoft}</strong> soft / <strong>${gs.needHard}</strong> hard · <strong class="text-coral">${gs.shortSoft}</strong> short of soft</span>`;
    }
    verdictEl.innerHTML = `<span class="p-wish-verdict-stamp mono ${stampCls}">${esc(stampText)}</span>${detailHtml}`;
  };

  const close = () => {
    document.removeEventListener('keydown', onKey);
    backdrop.remove();
    triggerEl?.focus?.();
  };

  const onKey = (ev) => {
    if (ev.key === 'Escape') {
      ev.preventDefault();
      if (isDirty && !ro && !escWarned) {
        escWarned = true;
        showToast('Unsaved changes — press Escape again or Cancel to discard.');
        backdrop.querySelector('#pw-save-btn')?.focus?.();
        return;
      }
      close();
      return;
    }
    if (ev.key === 'Tab' && modalEl) {
      const focusables = [...modalEl.querySelectorAll('button:not([disabled]):not([hidden]), input:not([disabled]):not([hidden]), select:not([disabled]), [tabindex]:not([tabindex="-1"])')].filter(
        (el) => el.offsetParent !== null
      );
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (ev.shiftKey && document.activeElement === first) {
        ev.preventDefault();
        last.focus();
      } else if (!ev.shiftKey && document.activeElement === last) {
        ev.preventDefault();
        first.focus();
      }
    }
  };
  document.addEventListener('keydown', onKey);
  backdrop.addEventListener('click', (ev) => {
    if (ev.target !== backdrop) return;
    if (isDirty && !ro) {
      showToast('Unsaved changes — click Save Wish Plan or Cancel to dismiss.');
      backdrop.querySelector('#pw-save-btn')?.focus?.();
      return;
    }
    close();
  });
  backdrop.querySelectorAll('[data-wish-close]').forEach((b) => b.addEventListener('click', close));

  // Goal selector (works in read-only too for local what-if inspection)
  backdrop.querySelectorAll('[data-pw-goal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      draft.pullGoal = btn.dataset.pwGoal;
      wepManuallyExpanded = false;
      backdrop.querySelectorAll('[data-pw-goal]').forEach((b) => {
        const active = b === btn;
        b.classList.toggle('active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      if (!ro) markDirty();
      computeLive();
    });
  });

  backdrop.querySelector('#pw-wep-expand-btn')?.addEventListener('click', () => {
    wepManuallyExpanded = true;
    computeLive();
  });

  // Pull Queue timing, Welkin what-if, add/reorder/delete/presets
  backdrop.querySelectorAll('[data-pw-timing]').forEach((btn) => {
    btn.addEventListener('click', () => {
      draft.pullTiming = btn.dataset.pwTiming === 'day1' ? 'day1' : 'end';
      backdrop.querySelectorAll('[data-pw-timing]').forEach((b) => {
        const active = b === btn;
        b.classList.toggle('active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      if (!ro) markDirty();
      computeLive();
    });
  });

  backdrop.querySelector('#pw-sim-welkin')?.addEventListener('click', () => {
    simulateWelkin = !simulateWelkin;
    computeLive();
  });

  const pqTierSel = backdrop.querySelector('#pw-pq-tier');
  const pqCofeatWrap = backdrop.querySelector('#pw-pq-cofeat-wrap');
  const syncCofeatVisibility = () => {
    if (!pqTierSel || !pqCofeatWrap) return;
    pqCofeatWrap.hidden = !String(pqTierSel.value || '').startsWith('weapon:');
  };
  pqTierSel?.addEventListener('change', syncCofeatVisibility);
  syncCofeatVisibility();

  const addPullStep = () => {
    if (ro) return;
    const nameEl = backdrop.querySelector('#pw-pq-name');
    const phaseEl = backdrop.querySelector('#pw-pq-phase');
    const cofeatEl = backdrop.querySelector('#pw-pq-cofeat');
    const label = String(nameEl?.value || '').trim();
    if (!label) {
      nameEl?.focus?.();
      return;
    }
    const [kind, target] = String(pqTierSel?.value || 'character:C0').split(':');
    draft.pullQueue.push({
      id: `pq_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      label,
      kind: kind === 'weapon' ? 'weapon' : 'character',
      target: target || (kind === 'weapon' ? 'R1' : 'C0'),
      phase: phaseEl?.value || '7.3-1',
      coFeaturedUseful: kind === 'weapon' ? Boolean(cofeatEl?.checked) : false
    });
    if (nameEl) nameEl.value = '';
    if (cofeatEl) cofeatEl.checked = false;
    markDirty();
    computeLive();
  };
  backdrop.querySelector('#pw-pq-add-btn')?.addEventListener('click', addPullStep);
  backdrop.querySelector('#pw-pq-name')?.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter') {
      ev.preventDefault();
      addPullStep();
    }
  });

  backdrop.querySelector('#pw-pq-list')?.addEventListener('click', (ev) => {
    if (ro) return;
    const presetBtn = ev.target.closest('[data-pw-preset]');
    if (presetBtn) {
      if (presetBtn.dataset.pwPreset === 'p1') {
        draft.pullQueue.push(
          { id: `pq_${Date.now()}_a`, label: 'Anastasya', kind: 'character', target: 'C0', phase: '7.3-1' },
          { id: `pq_${Date.now()}_b`, label: 'Danica', kind: 'character', target: 'C0', phase: '7.3-1' },
          { id: `pq_${Date.now()}_c`, label: 'Anastasya Sig', kind: 'weapon', target: 'R1', phase: '7.3-1', coFeaturedUseful: true }
        );
      } else if (presetBtn.dataset.pwPreset === 'p2') {
        draft.pullQueue.push(
          { id: `pq_${Date.now()}_v`, label: 'Varka', kind: 'character', target: 'C0', phase: '7.3-2' },
          { id: `pq_${Date.now()}_n`, label: 'Nicole', kind: 'character', target: 'C0', phase: '7.3-2' }
        );
      }
      markDirty();
      computeLive();
      return;
    }
    const upBtn = ev.target.closest('[data-pq-up]');
    if (upBtn) {
      const i = Number(upBtn.dataset.pqUp);
      if (i > 0 && i < draft.pullQueue.length) {
        [draft.pullQueue[i - 1], draft.pullQueue[i]] = [draft.pullQueue[i], draft.pullQueue[i - 1]];
        markDirty();
        computeLive();
      }
      return;
    }
    const dnBtn = ev.target.closest('[data-pq-down]');
    if (dnBtn) {
      const i = Number(dnBtn.dataset.pqDown);
      if (i >= 0 && i < draft.pullQueue.length - 1) {
        [draft.pullQueue[i], draft.pullQueue[i + 1]] = [draft.pullQueue[i + 1], draft.pullQueue[i]];
        markDirty();
        computeLive();
      }
      return;
    }
    const delBtn = ev.target.closest('[data-pq-del]');
    if (delBtn) {
      const i = Number(delBtn.dataset.pqDel);
      if (i >= 0 && i < draft.pullQueue.length) {
        draft.pullQueue.splice(i, 1);
        markDirty();
        computeLive();
      }
    }
  });

  const bindNum = (sel, key, min, max) => {
    const inp = backdrop.querySelector(sel);
    if (!inp) return;
    inp.addEventListener('input', (e) => {
      const n = Math.floor(Number(e.target.value) || 0);
      draft[key] = Math.min(max, Math.max(min, n));
      markDirty();
      computeLive();
    });
    inp.addEventListener('blur', (e) => {
      e.target.value = String(draft[key]);
    });
  };
  bindNum('#pw-primos', 'primogems', 0, 9999999);
  bindNum('#pw-fates', 'intertwinedFates', 0, 99999);
  bindNum('#pw-acquaint', 'acquaintFates', 0, 99999);
  bindNum('#pw-welkin', 'welkinDaysLeft', 0, 180);
  bindNum('#pw-bplvl', 'bpLevel', 1, 50);
  bindNum('#pw-cp', 'charPity', 0, 89);
  bindNum('#pw-wp', 'weaponPity', 0, 79);

  backdrop.querySelector('#pw-bp')?.addEventListener('change', (e) => {
    draft.hasBattlePass = Boolean(e.target.checked);
    const bpInput = backdrop.querySelector('#pw-bplvl');
    if (bpInput) bpInput.disabled = ro || !draft.hasBattlePass;
    markDirty();
    computeLive();
  });
  backdrop.querySelectorAll('[data-pw-cg]').forEach((b) =>
    b.addEventListener('click', () => {
      draft.charGuaranteed = b.dataset.pwCg === '1';
      markDirty();
      backdrop.querySelectorAll('[data-pw-cg]').forEach((x) => {
        const active = x === b;
        x.classList.toggle('active', active);
        x.setAttribute('aria-pressed', String(active));
      });
      computeLive();
    })
  );
  backdrop.querySelectorAll('[data-pw-fp]').forEach((b) =>
    b.addEventListener('click', () => {
      draft.weaponFatePoints = Number(b.dataset.pwFp) || 0;
      markDirty();
      backdrop.querySelectorAll('[data-pw-fp]').forEach((x) => {
        const active = x === b;
        x.classList.toggle('active', active);
        x.setAttribute('aria-pressed', String(active));
      });
      computeLive();
    })
  );

  backdrop.querySelector('#pw-reset-btn')?.addEventListener('click', () => {
    Object.assign(draft, initialDraft, { pullQueue: initialDraft.pullQueue.map((item) => ({ ...item })) });
    isDirty = false;
    escWarned = false;
    wepManuallyExpanded = false;
    simulateWelkin = false;
    backdrop.querySelector('#pw-primos').value = String(draft.primogems);
    backdrop.querySelector('#pw-fates').value = String(draft.intertwinedFates);
    backdrop.querySelector('#pw-acquaint').value = String(draft.acquaintFates);
    backdrop.querySelector('#pw-welkin').value = String(draft.welkinDaysLeft);
    backdrop.querySelector('#pw-bplvl').value = String(draft.bpLevel);
    backdrop.querySelector('#pw-bplvl').disabled = ro || !draft.hasBattlePass;
    backdrop.querySelector('#pw-bp').checked = draft.hasBattlePass;
    backdrop.querySelector('#pw-cp').value = String(draft.charPity);
    backdrop.querySelector('#pw-wp').value = String(draft.weaponPity);
    backdrop.querySelectorAll('[data-pw-goal]').forEach((b) => {
      const active = b.dataset.pwGoal === draft.pullGoal;
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', String(active));
    });
    backdrop.querySelectorAll('[data-pw-timing]').forEach((b) => {
      const active = b.dataset.pwTiming === draft.pullTiming;
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', String(active));
    });
    backdrop.querySelectorAll('[data-pw-cg]').forEach((x) => {
      const active = (x.dataset.pwCg === '1') === draft.charGuaranteed;
      x.classList.toggle('active', active);
      x.setAttribute('aria-pressed', String(active));
    });
    backdrop.querySelectorAll('[data-pw-fp]').forEach((x) => {
      const active = Number(x.dataset.pwFp) === draft.weaponFatePoints;
      x.classList.toggle('active', active);
      x.setAttribute('aria-pressed', String(active));
    });
    const resetBtn = backdrop.querySelector('#pw-reset-btn');
    if (resetBtn) resetBtn.hidden = true;
    computeLive();
  });

  const submitWishPlan = async () => {
    if (ro) return;
    const btn = backdrop.querySelector('#pw-save-btn');
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Saving...';
    }
    const prevWallet = {
      ...(account.wallet || {}),
      wishGoal: account.wallet?.wishGoal ? { ...account.wallet.wishGoal } : undefined
    };
    account.wallet = {
      ...(account.wallet || {}),
      primogems: draft.primogems,
      intertwinedFates: draft.intertwinedFates,
      acquaintFates: draft.acquaintFates,
      wishGoal: {
        ...(account.wallet?.wishGoal || {}),
        pullGoal: draft.pullGoal,
        pullTiming: draft.pullTiming,
        pullQueue: draft.pullQueue.map((item) => ({ ...item })),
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
      if (!state.isPreviewDemo) {
        await saveAccountSection(state.sessionUser, 'wallet', account.wallet);
      }
      isDirty = false;
      close();
      renderTodayView(todayContainer, account);
      showToast('Wish & pity plan saved');
    } catch (err) {
      account.wallet = prevWallet;
      if (isSessionExpiredError(err)) {
        close();
        handleSessionExpired('Your session expired. Please sign in again.');
        return;
      }
      showToast('Couldn’t save Wish Plan — check your connection.', {
        isError: true,
        actionLabel: 'Retry',
        onAction: () => submitWishPlan()
      });
      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Save Wish Plan';
      }
    }
  };

  backdrop.querySelector('#p-wish-form')?.addEventListener('submit', (ev) => {
    ev.preventDefault();
    submitWishPlan();
  });

  computeLive();
  const initialFocus = ro ? backdrop.querySelector('[data-wish-close]') : backdrop.querySelector('#pw-primos');
  initialFocus?.focus?.();
}

function renderPrefarmView(container, account) {
  const readOnly = isReadOnly();
  const patchCal = getPatchCalendarInfo(state.serverId);
  const queue = sortAndLabelPrefarmQueue(account.prefarmQueue || []);
  hydrateQueueMaterials(queue, 'prefarm');
  const waterfall = calculateWaterfallPrefarm(queue, account.inventory || {}, account.wallet || {});
  const sharedPool = calculatePrioritySharedPool(
    queue,
    account.inventory || {},
    account.wallet || {},
    patchCal.effectiveScheduleDay || 'Monday'
  );
  const poolItems = Array.isArray(sharedPool) ? sharedPool : [];
  const resinSummary = calcResinAllocationSummary(poolItems);
  const twoPass = calculateTwoPassMilestonePlan(queue, account.inventory || {}, account.wallet || {}, state.serverId);
  const moraStrategy = calcMoraStrategy(account, poolItems, twoPass, patchCal);
  const allCharKeys = getAllCharacterKeys().sort((a, b) => getCharacterMeta(a).name.localeCompare(getCharacterMeta(b).name));

  const targetsWithTel = queue.map((t) => {
    const wfRows = waterfall.get(t.id) || [];
    const pct = calcTargetReadinessPct(wfRows);
    const tel = calcTargetTelemetry(t, poolItems, state.serverId || 'NA');
    const ms = twoPass.byId.get(t.id) || null;
    return { ...t, wfRows, pct, tel, ms };
  });
  const weeklyGates = targetsWithTel.filter((t) => t.tel?.gatekeeper?.type === 'weekly');

  const queueKeys = [...new Set(queue.map((t) => t.characterKey).filter(Boolean))];
  const teamKeys = [...new Set((account.teams || []).flatMap((tm) => (Array.isArray(tm.members) ? tm.members : [])).filter(Boolean))];
  const ownedKeys = (account.characters || []).filter((c) => c.owned).map((c) => c.key);

  const scope = state.prefarmDomainScope || 'queue';
  const scopeCharKeys = scope === 'teams' ? teamKeys : scope === 'owned' ? ownedKeys : queueKeys;
  const domainReport = rankArtifactDomainEfficiency(
    scopeCharKeys,
    getAllStaticKitProfiles(),
    getCharacterMeta,
    getStaticSetVectors(),
    {
      deploymentMode: state.deploymentMode,
      scenarioMode: state.scenarioMode,
      buildLensByChar: state.buildLensByChar,
      activeModeByChar: state.activeModeByChar,
      withFurinaByChar: state.withFurinaByChar,
      savedTeams: account.teams || []
    }
  );

  const commitQueue = (nextQueue, { animate = true, debounceMs = 0 } = {}) => {
    account.prefarmQueue = nextQueue;
    const paint = () => renderPrefarmView(container, account);
    if (animate) runPrefarmTransition(paint);
    else paint();
    if (state.isPreviewDemo) return;
    const persist = async () => {
      try {
        await saveAccountSection(state.sessionUser, 'prefarmQueue', account.prefarmQueue);
      } catch (err) {
        showToast(`Prefarm save failed: ${err.message}`);
      }
    };
    if (debounceMs > 0) {
      clearTimeout(state.prefarmSaveTimer);
      state.prefarmSaveTimer = setTimeout(persist, debounceMs);
    } else {
      clearTimeout(state.prefarmSaveTimer);
      persist();
    }
  };

  const bucketColorMap = {
    talent: 'var(--p-mint)',
    weapon: 'var(--p-gold)',
    boss: 'var(--p-accent)',
    leyline: 'var(--p-text-secondary)'
  };
  const activeTab = state.prefarmSubTab === 'domains' ? 'domains' : 'queue';
  const resinDelta = patchCal.naturalResinToNext - resinSummary.totalResin;
  const fragileNeeded = resinDelta < 0 ? Math.ceil(Math.abs(resinDelta) / 60) : 0;
  const resinStampText =
    resinSummary.totalResin <= 0
      ? 'ALL MATS READY'
      : resinDelta >= 0
        ? `+${resinDelta.toLocaleString()} SURPLUS`
        : `${resinDelta.toLocaleString()} SHORT · ${fragileNeeded} FRAGILE`;
  const resinMaxScale = Math.max(patchCal.naturalResinToNext || 180, resinSummary.totalResin || 180, 180) * 1.1;
  const resinNeedPct = Math.min(100, (resinSummary.totalResin / resinMaxScale) * 100);
  const resinBudgetPct = Math.min(100, (patchCal.naturalResinToNext / resinMaxScale) * 100);

  const allWeaponMetaSorted = getAllWeaponKeys()
    .map((wk) => {
      const wm = getWeaponMeta(wk);
      return { key: wk, name: wm.name, rarity: wm.rarity || 4 };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
  const weaponOptionsHtml = allWeaponMetaSorted
    .map((wm) => `<option value="${esc(wm.key)}">${esc(wm.name)} (${wm.rarity}★)</option>`)
    .join('');

  container.innerHTML = `
    <section class="p-panel p-pf-command p-pf-dispatch">
      <div class="p-pf-topbar">
        <div class="p-pf-subtabs" role="tablist" aria-label="Prefarm Sections">
          <button type="button" role="tab" aria-selected="${activeTab === 'queue'}" class="p-pf-subtab ${activeTab === 'queue' ? 'is-active' : ''}" data-pf-tab="queue">
            <span>Build Queue</span>
            <span class="p-pf-count mono">${targetsWithTel.length}</span>
          </button>
          <button type="button" role="tab" aria-selected="${activeTab === 'domains'}" class="p-pf-subtab ${activeTab === 'domains' ? 'is-active' : ''}" data-pf-tab="domains">
            <span>Artifact Domains</span>
            <span class="p-pf-count mono">${domainReport.domains.length}</span>
          </button>
        </div>
        <div class="p-pf-top-right">
          <span class="p-stamp mono ${resinSummary.totalResin <= 0 || resinDelta >= 0 ? 'p-stamp-mint' : 'p-stamp-coral'}">${esc(resinStampText)}</span>
          ${
            !readOnly && activeTab === 'queue'
              ? `<button type="button" class="p-btn p-btn-primary p-btn-sm" data-pf-toggle-add aria-expanded="${Boolean(state.prefarmAddOpen)}">${
                  state.prefarmAddOpen ? 'Close' : '+ Add Character / Weapon'
                }</button>`
              : ''
          }
        </div>
      </div>

      <div class="p-pf-dispatch-ruler ${resinSummary.totalResin <= 0 || resinDelta >= 0 ? 'is-ok' : 'is-short'}">
        <div class="p-er-ruler-head">
          <span class="p-er-ruler-label">RESIN DISPATCH · BEFORE ${esc(patchCal.nextLabel).toUpperCase()}</span>
          <span class="mono p-er-ruler-readout">
            ${renderAssetIcon('materials', 'OriginalResin', 'Original Resin', 'icon-xs')}
            <strong>${resinSummary.totalResin.toLocaleString()}</strong>
            <span class="muted">NEEDED / ~${patchCal.naturalResinToNext.toLocaleString()} NATURAL BUDGET</span>
          </span>
        </div>
        <div class="p-er-track" title="Queue Resin (${resinSummary.totalResin.toLocaleString()}) vs Natural Budget before ${esc(patchCal.nextLabel)} (~${patchCal.naturalResinToNext.toLocaleString()})">
          <div class="p-er-fill" style="width:${resinNeedPct.toFixed(1)}%"></div>
          <div class="p-er-target-needle" style="left:${resinBudgetPct.toFixed(1)}%" title="Natural Resin Budget: ~${patchCal.naturalResinToNext.toLocaleString()}"></div>
          <div class="p-er-cur-marker" style="left:${resinNeedPct.toFixed(1)}%"></div>
        </div>
      </div>

      ${
        resinSummary.buckets.length
          ? `<div class="p-pf-legend-row">
               <div class="p-resin-legend">
                 ${resinSummary.buckets
                   .map(
                     (b) =>
                       `<span class="p-resin-leg-item mono"><span class="p-resin-dot" style="background:${bucketColorMap[b.id] || 'var(--p-accent)'};"></span>${esc(b.label)} <strong>${b.resin.toLocaleString()}</strong></span>`
                   )
                   .join('')}
               </div>
               <div class="p-pf-flags">
                 <span class="p-badge mono ${moraStrategy.statusTone === 'coral' ? 'p-badge-coral' : moraStrategy.statusTone === 'gold' ? 'p-badge-amber' : 'p-badge-mint'}">${renderAssetIcon('materials', 'Mora', 'Mora', 'icon-xs')} ${esc(moraStrategy.badgeText)}</span>
                 ${(() => {
                   const orePool = sharedPool.find((i) => i.key === 'MysticEnhancementOre');
                   const oreBag = Number(account.inventory?.MysticEnhancementOre?.count ?? 0);
                   const solventBag = Number(account.inventory?.DreamSolvent?.count ?? 0);
                   const oreHtml = orePool
                     ? `<span class="p-badge mono ${orePool.deficit > 0 ? 'p-badge-coral' : 'p-badge-mint'}">${renderAssetIcon('materials', 'MysticEnhancementOre', 'Mystic Enhancement Ore', 'icon-xs')} ${orePool.deficit > 0 ? `-${orePool.deficit.toLocaleString()} Ore` : `${oreBag.toLocaleString()} Ore ✓`}</span>`
                     : '';
                   const solvHtml = `<span class="p-badge mono ${solventBag < 5 ? 'p-badge-amber' : ''}">${renderAssetIcon('materials', 'DreamSolvent', 'Dream Solvent', 'icon-xs')} ${solventBag} Solvent</span>`;
                   return oreHtml + solvHtml;
                 })()}
                 ${weeklyGates
                   .map(
                     (t) =>
                       `<span class="p-badge mono p-cond-warn">${esc(t.isWeaponOnly ? (getWeaponMeta(t.weaponKey)?.name || t.weaponKey) : getCharacterMeta(t.characterKey).name)} · ~${t.tel.weeklyWeeks}w Weekly</span>`
                   )
                   .join('')}
               </div>
             </div>`
          : ''
      }

      ${
        !readOnly && activeTab === 'queue' && state.prefarmAddOpen
          ? `<form id="p-pf-add-form" class="p-pf-add-drawer p-pf-accession">
               <span class="p-pf-acc-tag mono">ACCESSION № ${String(targetsWithTel.length + 1).padStart(2, '0')}</span>
               <label class="proto-field p-pf-field-char">
                 <span>Character</span>
                 <select name="characterKey" class="proto-select">
                   <option value="__WEAPON_ONLY__">— Standalone Weapon Only —</option>
                   ${allCharKeys.map((k) => `<option value="${esc(k)}">${esc(getCharacterMeta(k).name)}</option>`).join('')}
                 </select>
               </label>
               <label class="proto-field p-pf-field-char">
                 <span>Paired / Target Weapon (1→90)</span>
                 <select name="weaponKey" class="proto-select">
                   <option value="">— None / Equipped —</option>
                   ${weaponOptionsHtml}
                 </select>
               </label>
               <label class="proto-field p-pf-field-sm">
                 <span>Priority</span>
                 <input type="number" name="tier" min="1" max="5" value="1" class="p-input mono" />
               </label>
               <label class="proto-field p-pf-field-sm">
                 <span>Lv.</span>
                 <input type="number" name="targetLevel" min="1" max="100" value="90" class="p-input mono" />
               </label>
               <label class="proto-field p-pf-field-xs">
                 <span>A</span>
                 <input type="number" name="tAuto" min="1" max="10" value="6" class="p-input mono" />
               </label>
               <label class="proto-field p-pf-field-xs">
                 <span>E</span>
                 <input type="number" name="tSkill" min="1" max="10" value="9" class="p-input mono" />
               </label>
               <label class="proto-field p-pf-field-xs">
                 <span>Q</span>
                 <input type="number" name="tBurst" min="1" max="10" value="9" class="p-input mono" />
               </label>
               <button type="submit" class="p-btn p-btn-primary">Stamp to Queue</button>
             </form>`
          : ''
      }
    </section>

    ${
      activeTab === 'queue'
        ? `<section class="p-pf-deck" aria-label="Build Queue">
             ${
               targetsWithTel.length
                 ? targetsWithTel
                     .map((t, idx) => {
                       const cm = getCharacterMeta(t.characterKey);
                       const el = String(cm.element || '').toLowerCase();
                       const funcPct = t.ms?.funcPct ?? t.pct;
                       const tLv = Number(t.targetLevel) || 90;
                       const tA = Number(t.targetTalent?.auto ?? t.targetTalents?.[0] ?? 6);
                       const tE = Number(t.targetTalent?.skill ?? t.targetTalents?.[1] ?? 9);
                       const tQ = Number(t.targetTalent?.burst ?? t.targetTalents?.[2] ?? 9);
                       const missingRows = t.wfRows.filter((r) => r.deficit > 0 || r.reservedByPrev > 0);
                       const isExpanded = state.prefarmExpandedId === t.id;
                       const visibleRows = isExpanded ? missingRows : missingRows.slice(0, 8);
                       const extraCount = Math.max(0, missingRows.length - visibleRows.length);
                       const safeVt = String(t.id || idx).replace(/[^a-zA-Z0-9_-]/g, '');
                       const reqNum = String(idx + 1).padStart(2, '0');
                       const slipStamp =
                         t.pct >= 100
                           ? { cls: 'is-fresh', text: 'ALL MATS READY' }
                           : funcPct >= 100
                             ? { cls: 'is-fresh', text: 'PLAYABLE DAY 1' }
                             : t.ms?.bossUnreleased
                               ? { cls: 'is-aging', text: 'WEEK-1 BOSS LOCK' }
                               : { cls: 'is-aging', text: String(t.tel.etaLabel || 'IN QUEUE').toUpperCase() };
                       return `
                         <article class="p-pf-card p-pf-slip" data-el="${esc(el)}" style="view-transition-name:pf-${safeVt};">
                           <div class="p-pf-slip-head mono">
                             <div class="p-pf-slip-head-left">
                               <span class="p-pf-rank">REQ № ${reqNum}</span>
                               ${
                                 t.ms?.bookName
                                   ? `<span class="p-pf-book-chip">${renderAssetIcon('materials', `PhilosophiesOf${t.ms.bookName}`, t.ms.bookName, 'icon-xs')}<span>${esc(t.ms.bookName)} · ${esc(t.ms.bookDays.join('/') || 'Sun')}</span></span>`
                                   : ''
                               }
                             </div>
                             <div class="p-pf-slip-head-right">
                               <span class="p-ink-stamp-sm ${slipStamp.cls}">${esc(slipStamp.text)}</span>
                               ${
                                 !readOnly
                                   ? `<div class="p-pf-actions">
                                        <button type="button" class="p-btn p-btn-outline p-btn-xs" data-p-pf-move="up" data-p-pf-id="${esc(t.id)}" ${idx === 0 ? 'disabled' : ''} aria-label="Move ${esc(cm.name)} up">↑</button>
                                        <button type="button" class="p-btn p-btn-outline p-btn-xs" data-p-pf-move="down" data-p-pf-id="${esc(t.id)}" ${idx === queue.length - 1 ? 'disabled' : ''} aria-label="Move ${esc(cm.name)} down">↓</button>
                                        <button type="button" class="p-btn p-btn-outline p-btn-xs text-coral" data-p-pf-del="${esc(t.id)}" aria-label="Remove ${esc(cm.name)}">×</button>
                                      </div>`
                                   : ''
                               }
                             </div>
                           </div>
                           <div class="p-pf-card-main">
                             <div class="p-pf-id">
                               <button type="button" class="p-target-portrait p-pf-portrait-btn" data-p-open-char="${esc(t.characterKey)}" title="Open ${esc(cm.name)} Sheet">
                                 ${renderAssetIcon('characters', t.characterKey, cm.name, 'icon-hud-char')}
                               </button>
                               <div class="p-pf-title-col">
                                 <div class="p-pf-name-row">
                                   <button type="button" class="p-pf-name-btn" data-p-open-char="${esc(t.characterKey)}">${esc(cm.name)}</button>
                                 </div>
                                 <div class="p-pf-sub-pills">
                                   <span class="p-pf-eta mono">${esc(t.tel.etaLabel)}</span>
                                   ${!t.isWeaponOnly ? `<button type="button" class="p-xref-link" data-p-open-char="${esc(t.characterKey)}">→ Dossier</button>` : ''}
                                   ${
                                     !readOnly
                                       ? `<select class="proto-select p-pf-wep-select" data-pf-wep="${esc(t.id)}" aria-label="Paired Target Weapon (Lv.1 to 90)">
                                            <option value="">+ Pair Weapon (1→90)</option>
                                            ${allWeaponMetaSorted
                                              .map(
                                                (wm) =>
                                                  `<option value="${esc(wm.key)}" ${t.weaponKey === wm.key ? 'selected' : ''}>⚔ ${esc(wm.name)} (${wm.rarity}★)</option>`
                                              )
                                              .join('')}
                                          </select>`
                                       : t.weaponKey
                                         ? `<span class="p-badge mono">⚔ ${esc(getWeaponMeta(t.weaponKey).name)}</span>`
                                         : ''
                                   }
                                 </div>
                               </div>
                             </div>

                             <div class="p-pf-steppers" aria-label="Target Level and Talents">
                               <div class="p-pf-step">
                                 <span class="p-pf-step-lbl">Lv</span>
                                 ${
                                   !readOnly
                                     ? `<button type="button" class="p-pf-step-btn" data-pf-step="level" data-pf-dir="-10" data-pf-id="${esc(t.id)}" aria-label="Decrease target level">−</button>`
                                     : ''
                                 }
                                 <strong class="mono">${tLv}</strong>
                                 ${
                                   !readOnly
                                     ? `<button type="button" class="p-pf-step-btn" data-pf-step="level" data-pf-dir="10" data-pf-id="${esc(t.id)}" aria-label="Increase target level">+</button>`
                                     : ''
                                 }
                               </div>
                               ${[
                                 ['auto', 'A', tA],
                                 ['skill', 'E', tE],
                                 ['burst', 'Q', tQ]
                               ]
                                 .map(
                                   ([field, lbl, val]) => `
                                 <div class="p-pf-step">
                                   <span class="p-pf-step-lbl">${lbl}</span>
                                   ${
                                     !readOnly
                                       ? `<button type="button" class="p-pf-step-btn" data-pf-step="${field}" data-pf-dir="-1" data-pf-id="${esc(t.id)}" aria-label="Decrease ${lbl}">−</button>`
                                       : ''
                                   }
                                   <strong class="mono ${val === 10 ? 'text-gold' : ''}">${val}</strong>
                                   ${
                                     !readOnly
                                       ? `<button type="button" class="p-pf-step-btn" data-pf-step="${field}" data-pf-dir="1" data-pf-id="${esc(t.id)}" aria-label="Increase ${lbl}">+</button>`
                                       : ''
                                   }
                                 </div>`
                                 )
                                 .join('')}
                             </div>

                             <div class="p-pf-progress-col">
                               <div class="p-pf-metro-head mono">
                                 <span class="${funcPct >= 100 ? 'text-mint' : 'text-gold'}">${
                                   t.pct >= 100
                                     ? 'ALL MATS READY ✓'
                                     : funcPct >= 100
                                       ? `PLAYABLE DAY 1 ✓`
                                       : `LV.80 PLAYABLE · ${funcPct}%`
                                 }</span>
                                 <span class="muted">${t.pct < 100 ? `FULL GOAL ${t.pct}%` : '100%'}</span>
                               </div>
                               <div class="p-pf-metro" title="Station 1: Lv.80 & Lv.8 Talents (${funcPct}%) · Station 2: Full Lv.${tLv} & ${tA}/${tE}/${tQ} (${t.pct}%)">
                                 <div class="p-pf-metro-rail">
                                   <span class="p-pf-metro-fill" style="width:${Math.round(funcPct >= 100 ? 60 + (t.pct / 100) * 40 : (funcPct / 100) * 60)}%;"></span>
                                 </div>
                                 <span class="p-pf-station is-start is-done"><i></i></span>
                                 <span class="p-pf-station is-mid ${funcPct >= 100 ? 'is-done' : ''}"><i></i><em class="mono">LV.80</em></span>
                                 <span class="p-pf-station is-end ${t.pct >= 100 ? 'is-done' : ''}"><i></i><em class="mono">MAX</em></span>
                               </div>
                             </div>
                           </div>

                           <div class="p-pf-mat-strip">
                             ${
                               visibleRows.length
                                 ? visibleRows
                                     .map(
                                       (r) => `
                                       <button type="button" class="p-pf-mat-chip ${r.reservedByPrev > 0 ? 'is-shared' : ''}" data-p-jump-mat="${esc(r.name)}" title="${esc(r.name)} · Owned ${r.owned.toLocaleString()} / Need ${r.needed.toLocaleString()}${r.reservedByPrev > 0 ? ` (${r.reservedByPrev.toLocaleString()} saved for ${r.reservedByLabel || 'higher priority'})` : ''}">
                                         ${renderAssetIcon('materials', r.key, r.name, 'icon-xs')}
                                         <span class="p-pf-mat-name">${esc(r.name)}</span>
                                         <span class="mono ${r.deficit > 0 ? 'text-coral' : 'text-mint'}">${r.deficit > 0 ? `-${r.deficit.toLocaleString()}` : '✓'}</span>
                                       </button>`
                                     )
                                     .join('') +
                                   (extraCount > 0 || isExpanded
                                     ? `<button type="button" class="p-pf-mat-more mono" data-p-pf-expand="${esc(t.id)}">${isExpanded ? 'Show less' : `+${extraCount} more`}</button>`
                                     : '')
                                 : '<span class="p-badge p-badge-mint mono">All materials ready</span>'
                             }
                           </div>
                         </article>`;
                     })
                     .join('')
                 : `<div class="p-panel muted">No characters queued yet — click <strong>+ Add Character</strong> above.</div>`
             }
           </section>`
        : `<section class="p-panel" aria-label="Artifact Domains &amp; Strongbox">
             <div class="p-panel-head" style="flex-wrap:wrap;gap:10px;">
               <h2 class="p-panel-title">Artifact Domains &amp; Strongbox</h2>
               <div class="p-lens-pills" role="group" aria-label="Domain Scope">
                 <button type="button" class="p-pill-btn ${scope === 'queue' ? 'active' : ''}" data-pf-scope="queue">Queue (${queueKeys.length})</button>
                 <button type="button" class="p-pill-btn ${scope === 'teams' ? 'active' : ''}" data-pf-scope="teams">Teams (${teamKeys.length})</button>
                 <button type="button" class="p-pill-btn ${scope === 'owned' ? 'active' : ''}" data-pf-scope="owned">Owned (${ownedKeys.length})</button>
               </div>
             </div>
             ${
               domainReport.domains.length
                 ? `<div class="p-dom-eff-grid">
                      ${domainReport.domains
                        .slice(0, 10)
                        .map((d, dIdx) => {
                          const badgeCls =
                            d.verdictTone === 'mint'
                              ? 'p-badge-mint'
                              : d.verdictTone === 'gold'
                                ? 'p-badge-gold'
                                : d.verdictTone === 'warn'
                                  ? 'p-cond-warn'
                                  : '';
                          const dSerial = String(dIdx + 1).padStart(2, '0');
                          return `
                            <article class="p-dom-eff-card p-dom-index-card ${dIdx === 0 ? 'is-top-domain' : ''}">
                              <div class="p-dom-eff-head">
                                <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-width:0;">
                                  <span class="p-dom-idx mono">${dSerial}</span>
                                  <strong style="font-size:14px;">${esc(d.domain)}</strong>
                                  <span class="p-badge mono">${esc(d.region)}</span>
                                </div>
                                <span class="p-badge mono ${badgeCls}">${esc(d.verdict)}</span>
                              </div>
                              <div class="p-dom-sets-pair">
                                ${d.sets
                                  .map((s) => {
                                    const sIcon = getArtifactIcon(s.name, 'flower') || s.icon || '';
                                    const isUnused = s.matchedChars.length === 0;
                                    return `
                                      <div class="p-dom-set-slot ${isUnused ? 'is-unused' : ''}">
                                        <button type="button" class="p-dom-set-btn" data-p-artset="4pc ${esc(s.name)}" title="Inspect 4pc ${esc(s.name)}">
                                          ${sIcon ? `<img src="${esc(sIcon)}" alt="" class="icon-xs" loading="lazy" />` : ''}
                                          <span>${esc(s.name)}</span>
                                        </button>
                                        <div class="p-dom-char-chips">
                                          ${
                                            s.matchedChars.length
                                              ? s.matchedChars
                                                  .map(
                                                    (mc) =>
                                                      `<button type="button" class="p-badge mono ${mc.rank === 1 ? 'p-badge-gold' : ''}" data-p-open-char="${esc(mc.key)}">#${mc.rank} ${esc(mc.name)}</button>`
                                                  )
                                                  .join('')
                                              : '<span class="muted" style="font-size:11.5px;">Fodder</span>'
                                          }
                                        </div>
                                      </div>`;
                                  })
                                  .join('')}
                              </div>
                            </article>`;
                        })
                        .join('')}
                    </div>`
                 : '<div class="muted" style="font-size:13px;">No characters in this scope.</div>'
             }
           </section>`
    }
  `;

  container.querySelectorAll('[data-pf-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.prefarmSubTab = btn.dataset.pfTab;
      runPrefarmTransition(() => {
        renderPrefarmView(container, account);
        animatePrefarmEntrance(container);
      });
    });
  });

  container.querySelector('[data-pf-toggle-add]')?.addEventListener('click', () => {
    state.prefarmAddOpen = !state.prefarmAddOpen;
    renderPrefarmView(container, account);
  });

  container.querySelectorAll('[data-pf-scope]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.prefarmDomainScope = btn.dataset.pfScope;
      renderPrefarmView(container, account);
    });
  });

  container.querySelectorAll('[data-p-pf-expand]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.pPfExpand;
      state.prefarmExpandedId = state.prefarmExpandedId === id ? null : id;
      renderPrefarmView(container, account);
    });
  });

  container.querySelectorAll('[data-p-jump-mat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.vaultCategory = 'All';
      state.vaultSearch = btn.dataset.pJumpMat;
      setActiveTab('vault');
    });
  });

  container.querySelectorAll('[data-p-artset]').forEach((btn) => {
    btn.addEventListener('click', () => openArtifactSetInspector(btn.dataset.pArtset, btn));
  });

  container.querySelectorAll('[data-p-open-char]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.inspectedCharKey = btn.dataset.pOpenChar;
      setActiveTab('roster');
    });
  });

  container.querySelectorAll('[data-pf-step]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (readOnly) return;
      const id = btn.dataset.pfId;
      const field = btn.dataset.pfStep;
      const dir = Number(btn.dataset.pfDir) || 0;
      let hitCrown = false;
      const next = (account.prefarmQueue || []).map((item) => {
        if (item.id !== id) return item;
        if (field === 'level') {
          const cur = Number(item.targetLevel) || 90;
          const nextLv = Math.max(20, Math.min(90, cur + dir));
          return { ...item, targetLevel: nextLv };
        }
        const curT = item.targetTalent || {
          auto: item.targetTalents?.[0] ?? 6,
          skill: item.targetTalents?.[1] ?? 9,
          burst: item.targetTalents?.[2] ?? 9
        };
        const nextVal = Math.max(1, Math.min(10, (Number(curT[field]) || 1) + dir));
        if (nextVal === 10) hitCrown = true;
        return { ...item, targetTalent: { ...curT, [field]: nextVal } };
      });
      commitQueue(next, { animate: false, debounceMs: 450 });
      pulseStepperValue(container, id, field, hitCrown);
    });
  });

  document.getElementById('p-pf-add-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    if (readOnly) return;
    const fd = new FormData(e.target);
    const characterKey = fd.get('characterKey');
    const selectedWeaponKey = String(fd.get('weaponKey') || '').trim();
    const isWeaponOnly = characterKey === '__WEAPON_ONLY__';
    if (isWeaponOnly && !selectedWeaponKey) {
      showToast('Select a Target Weapon for a standalone weapon entry.');
      return;
    }
    const existingChar = !isWeaponOnly ? (account.characters || []).find((c) => c.key === characterKey) : null;
    const newItem = {
      id: `pf_${isWeaponOnly ? selectedWeaponKey : characterKey}_${Date.now()}`,
      isWeaponOnly,
      characterKey: isWeaponOnly ? '' : characterKey,
      tier: Number(fd.get('tier')) || 1,
      currentLevel: isWeaponOnly ? 1 : existingChar?.level || 1,
      targetLevel: isWeaponOnly ? 1 : Number(fd.get('targetLevel')) || 90,
      currentTalent: existingChar?.talent || { auto: 1, skill: 1, burst: 1 },
      targetTalent: isWeaponOnly
        ? { auto: 1, skill: 1, burst: 1 }
        : {
            auto: Number(fd.get('tAuto')) || 6,
            skill: Number(fd.get('tSkill')) || 9,
            burst: Number(fd.get('tBurst')) || 9
          },
      weaponKey: selectedWeaponKey || existingChar?.equippedWeapon?.key || '',
      weaponCurrentLevel: selectedWeaponKey ? 1 : existingChar?.equippedWeapon?.level || 1,
      weaponTargetLevel: 90
    };
    state.prefarmAddOpen = false;
    commitQueue([...(account.prefarmQueue || []), newItem], { animate: true });
    showToast(`Added ${isWeaponOnly ? getWeaponMeta(selectedWeaponKey).name : getCharacterMeta(characterKey).name} to Prefarm`);
  });

  container.querySelectorAll('[data-pf-wep]').forEach((sel) => {
    sel.addEventListener('change', () => {
      if (readOnly) return;
      const id = sel.dataset.pfWep;
      const wk = sel.value || '';
      const nextQueue = (account.prefarmQueue || []).map((item) =>
        item.id === id ? { ...item, weaponKey: wk, weaponCurrentLevel: 1, weaponTargetLevel: 90 } : item
      );
      commitQueue(nextQueue, { animate: false });
      showToast(wk ? `Paired ${getWeaponMeta(wk).name} (Lv.1→90)` : 'Cleared paired weapon');
    });
  });

  container.querySelectorAll('[data-p-pf-move]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.pPfId;
      const dir = btn.dataset.pPfMove;
      const list = [...(account.prefarmQueue || [])];
      const idx = list.findIndex((x) => x.id === id);
      if (idx < 0) return;
      const swap = dir === 'up' ? idx - 1 : idx + 1;
      if (swap < 0 || swap >= list.length) return;
      [list[idx], list[swap]] = [list[swap], list[idx]];
      commitQueue(list, { animate: true });
    });
  });

  container.querySelectorAll('[data-p-pf-del]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.pPfDel;
      commitQueue((account.prefarmQueue || []).filter((x) => x.id !== id), { animate: true });
      showToast('Removed from Queue');
    });
  });
}

/* ---------- View 3: Roster + Dossier ---------- */
function renderStatRadarSvg(combat, primaryStat = 'ATK', statCap = null, substatWeights = null) {
  const isHpPrimary = primaryStat === 'HP';
  const isDefPrimary = primaryStat === 'DEF';
  const hpTarget = statCap && isHpPrimary ? Math.max(35000, Number(statCap)) : 45000;
  const topAxis = isHpPrimary
    ? { label: 'HP', val: Math.min(1, (combat?.maxHp || 0) / hpTarget), isPrimary: true }
    : isDefPrimary
      ? { label: 'DEF', val: Math.min(1, (combat?.totalDef || 0) / 2600), isPrimary: true }
      : { label: 'ATK', val: Math.min(1, (combat?.totalAtk || 0) / 2500), isPrimary: true };

  const emRelevant = Number(substatWeights?.eleMas || 0) > 0 || (combat?.em || 0) >= 40;
  const fourthAxis =
    (isHpPrimary || isDefPrimary) && !emRelevant
      ? { label: 'ATK', val: Math.min(1, (combat?.totalAtk || 0) / 2200) }
      : { label: 'EM', val: Math.min(1, (combat?.em || 0) / 400) };

  const axes = [
    topAxis,
    { label: 'CRIT', val: Math.min(1, ((combat?.critRate || 5) * 2 + (combat?.critDmg || 50)) / 360) },
    { label: 'ER', val: Math.min(1, ((combat?.er || 100) - 100) / 120) },
    fourthAxis,
    { label: 'DMG', val: Math.min(1, (combat?.dmgBonus || 0) / 70) }
  ];
  const cx = 75, cy = 75, r = 46;
  const pt = (i, scale) => {
    const a = (-Math.PI / 2) + (i * 2 * Math.PI) / 5;
    return [cx + Math.cos(a) * r * scale, cy + Math.sin(a) * r * scale];
  };
  const ringPts = (s) => axes.map((_, i) => pt(i, s).map((n) => n.toFixed(1)).join(',')).join(' ');
  const rawPts = axes.map((ax, i) => pt(i, Math.max(0.18, ax.val)));
  const polyPts = rawPts.map((p) => p.map((n) => n.toFixed(1)).join(',')).join(' ');
  const dots = rawPts
    .map(([x, y], i) => `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${i === 0 ? '2.8' : '2'}" fill="${i === 0 ? 'var(--p-gold)' : 'var(--el-ink, var(--p-accent))'}" />`)
    .join('');
  const labels = axes
    .map((ax, i) => {
      const [x, y] = pt(i, 1.32);
      const fill = ax.isPrimary ? 'var(--p-gold)' : 'var(--p-text-secondary)';
      return `<text x="${x.toFixed(1)}" y="${(y + 3).toFixed(1)}" text-anchor="middle" fill="${fill}" font-size="10" font-weight="${ax.isPrimary ? '700' : '600'}" font-family="var(--p-font-mono)">${ax.label}</text>`;
    })
    .join('');

  return `
    <svg viewBox="0 0 150 150" width="150" height="150" aria-hidden="true" class="p-radar-svg">
      <polygon points="${ringPts(1)}" fill="none" stroke="var(--p-border)" stroke-width="1" />
      <polygon points="${ringPts(0.6)}" fill="none" stroke="var(--p-border)" stroke-width="1" stroke-dasharray="2 2" />
      <polygon class="p-radar-poly" points="${polyPts}" fill="var(--el-wash, rgba(94,234,212,0.18))" stroke="var(--el-ink, var(--p-accent))" stroke-width="1.6" />
      ${dots}
      ${labels}
    </svg>`;
}

function renderRosterView(container, account) {
  const readOnly = isReadOnly();
  const disabled = readOnly ? 'disabled' : '';
  const ownedMap = new Map((account.characters || []).map((c) => [c.key, c]));
  const prefarmSet = new Set((account.prefarmQueue || []).map((t) => t.characterKey));
  const allKeys = [...new Set([...getAllCharacterKeys(), ...ownedMap.keys()])];

  const chars = allKeys.map((key) => {
    const owned = ownedMap.get(key);
    const meta = getCharacterMeta(key);
    const equippedWeapon = (account.weapons || []).find((w) => w.location === key) || owned?.equippedWeapon || null;
    const equippedArtifacts = (account.artifacts || []).filter((a) => a.location === key);
    return owned
      ? { ...owned, owned: true, meta, equippedWeapon, equippedArtifacts: equippedArtifacts.length ? equippedArtifacts : (owned.equippedArtifacts || []) }
      : { key, owned: false, level: 0, constellation: 0, meta, equippedWeapon: null, equippedArtifacts: [] };
  });

  if (state.inspectedCharKey) {
    const char = chars.find((c) => c.key === state.inspectedCharKey) || chars[0];
    const kitData = getCharacterKit(char.key);
    const savedLoadouts = char.owned ? getCharLoadouts(account, char.key) : [];
    const selectedLoadoutId = state.selectedLoadoutByChar[char.key] || null;
    const activeLoadout = selectedLoadoutId ? savedLoadouts.find((l) => l.id === selectedLoadoutId) || null : null;
    if (selectedLoadoutId && !activeLoadout) delete state.selectedLoadoutByChar[char.key];
    const activeProv = activeLoadout ? resolveLoadoutProvenance(activeLoadout, char.key, account) : null;
    const liveWeapon = char.equippedWeapon;
    const liveArtifacts = char.equippedArtifacts || [];
    const weapon = activeLoadout ? (activeLoadout.weapon || null) : liveWeapon;
    const displayArtifacts = activeLoadout ? (activeLoadout.artifacts || []) : liveArtifacts;
    const weaponMeta = weapon ? getWeaponMeta(weapon.key) : null;
    const weaponStats = weapon ? getWeaponStats(weapon.key) : null;
    if (activeLoadout && weapon?.key && !weaponStats) {
      ensureWeaponStats(weapon.key).then((s) => {
        if (s && state.inspectedCharKey === char.key) renderRosterView(container, account);
      });
    }
    const selectedLens = state.buildLensByChar[char.key] || '';
    const selectedModeId = state.activeModeByChar[char.key] || '';
    const priorityDial = state.priorityDialByChar[char.key] ?? 50;
    const staticProfile = getStaticKitProfile(char.key);
    const allProfiles = getAllStaticKitProfiles();
    const setVectors = getStaticSetVectors();
    const furinaInSavedSquad = (account.teams || []).some((t) => {
      const members = Array.isArray(t.members) ? t.members : [];
      return members.includes(char.key) && members.includes('Furina');
    });
    const withFurina = state.withFurinaByChar[char.key] ?? furinaInSavedSquad;
    const sandboxCtx = staticProfile
      ? applySandboxContext(char.key, staticProfile, {
          deploymentMode: state.deploymentMode,
          scenarioMode: state.scenarioMode,
          activeLens: selectedLens,
          activeModeId: selectedModeId,
          constellation: char.constellation || 0,
          withFurina,
          priorityDial,
          allProfiles,
          charMetaFn: getCharacterMeta
        })
      : null;
    const effectiveExplicitLens = selectedLens || (sandboxCtx?.chosenMode?.lens || '');
    const combat = computeCharacterCombatStats(
      char,
      weapon,
      displayArtifacts,
      kitData,
      weaponStats,
      effectiveExplicitLens,
      sandboxCtx?.effectiveSubstatWeights || null
    );
    const activeLens = combat?.activeLens || {
      lens: sandboxCtx?.activeLens || combat?.kitAnalysis?.roleInfo?.primaryRole || 'Quickswap Support',
      reason: 'Kit default'
    };
    const buildLenses = (staticProfile?.playstyleLenses?.length ? staticProfile.playstyleLenses : combat?.kitAnalysis?.roleInfo?.buildLenses) || [];
    const capabilities = combat?.kitAnalysis?.roleInfo?.capabilities || combat?.kitAnalysis?.roleInfo?.functionTags || [];
    const elemStat = combat?.dmgBonus || 0;
    const elemLabel = combat?.dmgBonusKey ? formatStatKey(combat.dmgBonusKey) : `${char.meta.element || 'Elemental'} DMG%`;
    const elAttr = String(char.meta.element || '').toLowerCase();
    const talArr = char.talent ? [char.talent.auto || 1, char.talent.skill || 1, char.talent.burst || 1] : (char.talents || [1, 1, 1]);
    const erReport = evaluateErComfort(char, combat, account.teams || [], account.weapons || [], kitData, combat?.kitAnalysis, char.equippedArtifacts || []);
    const kitScaling = extractKitScaling(char.key, kitData, combat?.kitAnalysis);
    const statCapVal = staticProfile?.statThresholdCurve?.ceiling || staticProfile?.features?.threshold_cap_value || null;
    const modulatedCtx = sandboxCtx ? modulateContextWithEquippedTotals(sandboxCtx, staticProfile, combat, statCapVal) : null;
    const baseWeights = deriveSubstatRelevanceMap(char, combat?.kitAnalysis, weapon, char.equippedArtifacts || [], erReport, combat, kitData);
    const substatWeights = modulatedCtx?.effectiveSubstatWeights ? { ...baseWeights, ...modulatedCtx.effectiveSubstatWeights } : baseWeights;
    const roleLabel = modulatedCtx?.chosenMode?.label || combat?.kitAnalysis?.roleInfo?.primaryRole || 'Kit Scaling';
    const recSets =
      staticProfile && modulatedCtx && setVectors.length
        ? rankArtifactSetsByVector(char.meta, staticProfile, modulatedCtx, setVectors, kitData)
        : deriveArtifactSetRecommendations(char, combat?.kitAnalysis, kitScaling, kitData);
    const primaryStat = resolvePrimaryStat(combat?.kitAnalysis, kitScaling, staticProfile);
    const rawScalingList = kitScaling?.scalingStats?.length ? [...kitScaling.scalingStats] : [primaryStat];
    const scalingStatsList = [primaryStat, ...rawScalingList.filter((s) => s !== primaryStat)];
    const effectiveErReq = staticProfile?.features?.zero_energy
      ? 0
      : Math.max(100, (erReport?.baseReq || 100) + (modulatedCtx?.erDeltaPct || 0));
    const prevSnap = state.lastDossierSnap?.charKey === char.key ? state.lastDossierSnap : null;
    const currWrv = Math.round(combat?.wrvPct || 0);
    const wrvChanged = Boolean(prevSnap && prevSnap.wrv !== currWrv);
    const erChanged = Boolean(prevSnap && prevSnap.erReq !== effectiveErReq);
    const currSubTiers = {};
    for (const k of ['hp', 'hp_', 'atk', 'atk_', 'def', 'def_', 'eleMas', 'enerRech_', 'critRate_', 'critDMG_']) {
      currSubTiers[k] = classifySubstatRelevance({ key: k, value: 1 }, substatWeights).tier;
    }
    const currSetList = recSets.map((r) => r.set);
    state.lastDossierSnap = { charKey: char.key, wrv: currWrv, erReq: effectiveErReq, subTiers: currSubTiers, sets: currSetList };
    const slotOrder = { flower: 0, plume: 1, sands: 2, goblet: 3, circlet: 4 };
    const sortedArts = [...displayArtifacts].sort((a, b) => (slotOrder[a.slotKey] ?? 9) - (slotOrder[b.slotKey] ?? 9));
    const setCounts = {};
    sortedArts.forEach((a) => {
      if (a.setKey) setCounts[a.setKey] = (setCounts[a.setKey] || 0) + 1;
    });
    const activeSets = Object.entries(setCounts)
      .filter(([, n]) => n >= 2)
      .map(([setKey, n]) => ({ setKey, count: n, bonus: n >= 4 ? '4pc Active' : '2pc Active' }));
    const rawTargetTal = char.targetTalent
      ? [char.targetTalent.auto, char.targetTalent.skill, char.targetTalent.burst]
      : Array.isArray(char.targetTalents)
        ? char.targetTalents
        : [];
    const targetTalDefaults = [0, 1, 2].map((i) => {
      const n = Number(rawTargetTal[i]);
      if (char.status === 'Built') return Math.max(talArr[i] || 1, Number.isFinite(n) && n > 0 ? n : talArr[i] || 9);
      return Number.isFinite(n) && n > 0 ? n : Math.max(talArr[i] || 1, 9);
    });

    if (!kitData || kitData.affiliation === undefined || (weapon && !weaponStats)) {
      Promise.all([
        !kitData || kitData.affiliation === undefined ? ensureCharacterKitAndStats(char.key) : Promise.resolve(false),
        weapon && !weaponStats ? ensureWeaponStats(weapon.key) : Promise.resolve(false)
      ]).then((res) => {
        if (res.some(Boolean) && state.inspectedCharKey === char.key) {
          renderRosterView(container, account);
        }
      });
    }

  container.innerHTML = `
      <div class="p-toolbar">
        <button type="button" id="p-back-roster" class="p-btn p-btn-outline p-btn-sm">← All Characters</button>
        <span class="muted">${esc(char.meta.name)} · ${esc(char.meta.element)} · ${esc(char.meta.weaponType)} · ${char.meta.rarity}★</span>
      </div>

      <section class="p-dossier-hero p-specimen-plate p-zine-dossier" data-el="${esc(elAttr)}" data-rarity="${char.meta.rarity || 5}">
        <span class="p-crop p-crop-tl" aria-hidden="true">+</span>
        <span class="p-crop p-crop-tr" aria-hidden="true">+</span>
        <span class="p-crop p-crop-bl" aria-hidden="true">+</span>
        <span class="p-crop p-crop-br" aria-hidden="true">+</span>
        <div class="p-dossier-poster-bg" aria-hidden="true">${esc(char.meta.element || '')}</div>

        <div class="p-zine-strip">
          <div class="p-zine-strip-left mono">
            <span class="p-zine-issue-circle">${char.meta.rarity || 5}★</span>
            <span>${esc(
              (() => {
                const rawReg = (kitData?.region || char.meta.region || 'Teyvat').replace(/^REGION_/i, '');
                const nation = rawReg && rawReg.toLowerCase() !== 'unknown' ? rawReg : 'Teyvat';
                const aff = (kitData?.affiliation || char.meta.affiliation || '').trim();
                return aff
                  ? `${nation.toUpperCase()} ARCHIVE · ${aff.toUpperCase()}`
                  : `${nation.toUpperCase()} ARCHIVE · ${String(char.meta.element || '').toUpperCase()} / ${String(char.meta.weaponType || '').toUpperCase()}`;
              })()
            )}</span>
          </div>
          <div class="p-zine-strip-right">
            <span class="p-zine-stamp mono">${esc(char.constellation ? `C${char.constellation}` : 'C0')}${weapon ? `·R${weapon.refinement || 1}` : ''}</span>
            <span class="p-zine-barcode" aria-hidden="true"></span>
          </div>
        </div>

        <div class="p-portrait-box" style="view-transition-name:hero-portrait;">
          <div class="p-specimen-frame">
            ${renderGachaSplash(char.key, char.meta.name)}
            <div class="p-specimen-plate-cap">
              <span class="mono">${esc(char.meta.element || '').toUpperCase()} · ${esc(char.meta.weaponType || '').toUpperCase()}</span>
              <span class="mono text-gold">${'★'.repeat(char.meta.rarity || 5)}</span>
            </div>
          </div>
          <div class="p-const-metro" aria-label="Constellation ${char.constellation || 0} of 6">
            <div class="p-const-metro-rail" aria-hidden="true"></div>
            ${[1, 2, 3, 4, 5, 6]
              .map((i) => `<div class="p-const-stop ${(char.constellation || 0) >= i ? 'is-on' : ''}"><span class="p-const-node"></span><span class="mono">C${i}</span></div>`)
              .join('')}
          </div>
        </div>

        <div style="position:relative;z-index:1;">
          <div class="p-dossier-head-plate">
            <h2 class="proto-dossier-name" style="view-transition-name:hero-name;">${esc(char.meta.name)}</h2>
            <span class="mono muted p-dossier-meta-line">LV.${char.level || 1} · A/E/Q ${talArr.join('/')} · <abbr title="Artifact-only Crit Value = (CRIT Rate × 2) + CRIT DMG">${(combat?.subCv || 0).toFixed(1)} CV</abbr></span>
          </div>

          <div class="p-xref-strip" aria-label="Cross-references">
            <button type="button" class="p-xref-link" data-p-jump-view="teams">→ Teams Lab</button>
            <button type="button" class="p-xref-link" data-p-jump-view="prefarm">→ Prefarm Queue</button>
            <button type="button" class="p-xref-link" data-p-open-weapon-rank="true">→ Weapon Rankings</button>
            ${
              activeSets.length
                ? `<span class="p-xref-set mono">${activeSets.map((s) => `${esc(splitPascalSet(s.setKey))} (${s.count}pc)`).join(' · ')}</span>`
                : ''
            }
          </div>

          <div class="p-stats-radar-wrap">
            <div class="p-stat-grid">
              <div class="p-stat-row"><span class="muted">HP</span><strong class="mono">${Math.round(combat?.maxHp || 0).toLocaleString()}</strong></div>
              <div class="p-stat-row"><span class="muted">ATK</span><strong class="mono">${Math.round(combat?.totalAtk || 0).toLocaleString()}</strong></div>
              <div class="p-stat-row"><span class="muted">DEF</span><strong class="mono">${Math.round(combat?.totalDef || 0).toLocaleString()}</strong></div>
              <div class="p-stat-row"><span class="muted">EM</span><strong class="mono">${Math.round(combat?.em || 0).toLocaleString()}</strong></div>
              <div class="p-stat-row"><span class="muted">CRIT Rate</span><strong class="mono">${(combat?.critRate || 5).toFixed(1)}%</strong></div>
              <div class="p-stat-row"><span class="muted">CRIT DMG</span><strong class="mono">${(combat?.critDmg || 50).toFixed(1)}%</strong></div>
              <div class="p-stat-row">
                <span class="muted">ER% ${effectiveErReq > 0 ? `<span style="font-size:11.5px;opacity:0.78;">(${esc(sandboxCtx?.deploymentMode?.shortLabel || 'Solo')} ~${effectiveErReq}%)</span>` : '<span style="font-size:11.5px;opacity:0.78;">(0-Energy)</span>'}</span>
                <strong class="mono ${erChanged ? 'is-changed ' : ''}${effectiveErReq > 0 && (combat?.er || 100) < effectiveErReq ? 'text-amber' : 'text-mint'}">${(combat?.er || 100).toFixed(1)}%</strong>
              </div>
              <div class="p-stat-row"><span class="muted">${esc(elemLabel)}</span><strong class="mono">${elemStat.toFixed(1)}%</strong></div>
            </div>
            <div style="display:flex;justify-content:center;">${renderStatRadarSvg(combat, primaryStat, statCapVal, substatWeights)}</div>
          </div>

          ${renderBuildCalibrationStripHtml({
            combat,
            primaryStat,
            statCapVal,
            substatWeights,
            effectiveErReq,
            zeroEnergy: Boolean(staticProfile?.features?.zero_energy),
            modeLabel: sandboxCtx?.deploymentMode?.shortLabel || 'Solo'
          })}

          ${
            weaponMeta
              ? `<button type="button" class="p-row p-wep-trigger" style="margin-top:8px;" data-p-open-weapon-rank="true" title="Click to open ML Weapon Rankings (Owned / All & Signature)">
                   <div class="p-row-left">
                     ${renderAssetIcon('weapons', weapon.key, weaponMeta.name, 'icon-sm')}
                     <div>
                       <div class="p-row-title">${esc(weaponMeta.name)}</div>
                       <div class="p-row-sub mono">Lv.${weapon.level || 90} · R${weapon.refinement || 1}</div>
                     </div>
                   </div>
                   <span class="p-badge mono">R${weapon.refinement || 1} Equipped · Rankings ↗</span>
                 </button>`
              : `<button type="button" class="p-row p-wep-trigger" style="margin-top:8px;" data-p-open-weapon-rank="true">
                   <div class="p-row-left">
                     <div>
                       <div class="p-row-title">No Weapon Equipped</div>
                       <div class="p-row-sub">Click to view ML Weapon Rankings &amp; Signature</div>
                     </div>
                   </div>
                   <span class="p-badge mono">Rankings ↗</span>
                 </button>`
          }

          <div class="p-art-strip">
            ${['flower', 'plume', 'sands', 'goblet', 'circlet']
              .map((slot) => {
                const art = (char.equippedArtifacts || []).find((a) => a.slotKey === slot);
                if (!art) return `<div class="p-art-slot muted">${slot}</div>`;
                const icon = getArtifactIcon(art.setKey, art.slotKey);
                return `
                  <div class="p-art-slot" title="${esc(formatStatKey(art.mainStatKey))}">
                    ${icon ? `<img src="${icon}" alt="${esc(slot)}" />` : ''}
                    <span class="mono text-gold">+${art.level ?? 20}</span>
                    <span class="p-art-main-lbl">${esc(formatShortStatKey(art.mainStatKey))}</span>
                  </div>`;
              })
              .join('')}
          </div>
        </div>
      </section>

      <div class="p-subtabs" role="tablist" aria-label="Character dossier sections">
        <button type="button" class="p-pill-btn ${state.dossierTab === 'loadout' ? 'active' : ''}" role="tab" aria-selected="${state.dossierTab === 'loadout'}" data-p-dtab="loadout">Loadout &amp; Build</button>
        <button type="button" class="p-pill-btn ${state.dossierTab === 'kit' ? 'active' : ''}" role="tab" aria-selected="${state.dossierTab === 'kit'}" data-p-dtab="kit">Kit &amp; Codex</button>
      </div>

      ${
        state.dossierTab === 'kit'
          ? `<section id="p-kit-codex" class="p-list" style="gap:16px;">
               <div class="p-kit-toolbar">
                 <div class="p-filter-pills" role="tablist" aria-label="Kit section filter">
                   ${[
                     { id: 'talents', label: 'Talents' },
                     { id: 'passives', label: 'Passives' },
                     { id: 'constellations', label: 'Constellations' },
                     { id: 'all', label: 'All' }
                   ]
                     .map(
                       (tab) =>
                         `<button type="button" class="p-pill-btn ${state.kitSectionFilter === tab.id ? 'active' : ''}" role="tab" aria-selected="${state.kitSectionFilter === tab.id}" aria-controls="p-kit-panels" data-kit-tab="${tab.id}">${tab.label}</button>`
                     )
                     .join('')}
                 </div>
                 <div class="p-lens-pills" role="group" aria-label="Kit reading mode">
                   <button type="button" class="p-pill-btn ${state.kitTextMode === 'razor' ? 'active' : ''}" data-kit-mode="razor" title="Distilled mechanical bullets (no lore fluff, no truncation)">Razor TL;DR</button>
                   <button type="button" class="p-pill-btn ${state.kitTextMode === 'full' ? 'active' : ''}" data-kit-mode="full" title="Full Hoyoverse in-game text">Full Text</button>
                 </div>
               </div>
               <div id="p-kit-panels" class="p-list" style="gap:20px;">
               ${
                 kitData
                   ? (() => {
                       const conLevel = Number(char.constellation || 0);
                       const filt = state.kitSectionFilter || 'talents';
                       const razor = staticProfile?.razorSummary || null;
                       const isRazor = state.kitTextMode === 'razor' && Boolean(razor);
                       const razorBanner = isRazor
                         ? `<div class="p-razor-banner">
                              <div class="p-razor-rule mono">${esc(razor.statsRule)}</div>
                            </div>`
                         : '';
                       const renderGroup = (key, heading, entries, isCon = false) =>
                         entries.length && (filt === 'all' || filt === key)
                           ? `<div data-kit-panel="${key}">
                                <h3 class="p-kit-section-title">${heading}</h3>
                                <div class="p-kit-grid">
                                  ${entries
                                    .map((entry, idx) => {
                                      const unlocked = isCon ? idx + 1 <= conLevel : false;
                                      const locked = isCon && char.owned && !unlocked;
                                      const cls = isCon ? (unlocked ? 'is-unlocked' : locked ? 'is-locked' : '') : '';
                                      const bullets = isRazor && Array.isArray(entry.razorBullets) && entry.razorBullets.length ? entry.razorBullets : null;
                                      return `
                                        <article class="p-kit-card ${cls}" data-el="${esc(elAttr)}">
                                          <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:10px;">
                                            <strong style="font-size:14.5px;line-height:1.3;">${esc(entry.title)}</strong>
                                            <span class="p-badge mono ${unlocked ? 'p-badge-mint' : ''}" style="flex-shrink:0;">${esc(entry.tag)}</span>
                                          </div>
                                          ${
                                            bullets
                                              ? `<ul class="p-razor-bullets">${bullets.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>`
                                              : `<p class="p-kit-desc">${formatGenshinRichText(entry.desc)}</p>`
                                          }
                                        </article>`;
                                    })
                                    .join('')}
                                </div>
                              </div>`
                           : '';

                       return (
                         razorBanner +
                         renderGroup(
                           'talents',
                           'Active Talents',
                           (kitData.talents || []).map((t) => {
                             const k = String(t.kind || '').toLowerCase();
                             const razorBullets = razor
                               ? k.includes('burst')
                                 ? razor.burst
                                 : k.includes('skill')
                                   ? razor.skill
                                   : razor.na
                               : null;
                             return { tag: formatKitTag(t.kind), title: t.name, desc: t.description, razorBullets };
                           })
                         ) +
                         renderGroup(
                           'passives',
                           'Ascension Passives',
                           (kitData.passives || []).map((p, i) => ({
                             tag: formatPassiveTag(p, i),
                             title: p.name,
                             desc: p.description,
                             razorBullets: razor?.passives?.[i]?.bullets || null
                           }))
                         ) +
                         renderGroup(
                           'constellations',
                           `Constellations (${conLevel}/6)`,
                           (kitData.constellations || []).map((c, i) => ({
                             tag: `C${i + 1}`,
                             title: c.name,
                             desc: c.description,
                             razorBullets: razor?.constellations?.[i]?.bullets || null
                           })),
                           true
                         )
                       );
                     })()
                   : '<div class="p-panel muted">Loading character kit from catalog...</div>'
               }
               </div>
             </section>`
          : `<section class="p-panel p-tactical-deck">
               <div class="p-deck-controls">
                 <div class="p-control-group">
                   <span class="p-control-label">Build Mode</span>
                   ${
                     buildLenses.length > 1
                       ? `<div class="p-lens-pills" role="group" aria-label="Build Mode">
                            ${buildLenses
                              .map((l) => {
                                const isActive = l.modeId ? sandboxCtx?.activeModeId === l.modeId : activeLens.lens === l.id;
                                return `<button type="button" class="p-pill-btn ${isActive ? 'active' : ''}" data-p-lens="${esc(l.id)}" data-p-modeid="${esc(l.modeId || '')}" title="${esc(l.condition || l.label)}">${esc(l.label)}</button>`;
                              })
                              .join('')}
                          </div>`
                       : `<span class="p-badge p-badge-gold mono">${esc(buildLenses[0]?.label || roleLabel)}</span>`
                   }
                 </div>
                 <div class="p-control-cluster">
                   ${
                     !/support|healer|shield|buffer|enabler|off-field|sub-dps/i.test(activeLens.lens) &&
                     char.key !== 'Furina' &&
                     !sandboxCtx?.reactionCritDominant
                       ? `<div class="p-control-group">
                            <span class="p-control-label">Teammate Hook</span>
                            <button type="button" class="p-pill-btn ${withFurina ? 'active' : ''}" data-p-furina="toggle" title="Pair with Furina (Salon Solitaire HP drain unlocks 4pc Marechaussee Hunter +36% CRIT Rate on any on-field carry)">+ Furina (MH 4pc)</button>
                          </div>`
                       : ''
                   }
                   <div class="p-control-group">
                     <span class="p-control-label">Content</span>
                     <div class="p-lens-pills" role="group" aria-label="Content Mode">
                       ${Object.values(DEPLOYMENT_MODES)
                         .map(
                           (m) =>
                             `<button type="button" class="p-pill-btn ${state.deploymentMode === m.id ? 'active' : ''}" data-p-deploy="${m.id}" title="${esc(m.note)}">${esc(m.shortLabel)}</button>`
                         )
                         .join('')}
                     </div>
                   </div>
                 </div>
               </div>
               <div class="p-deck-telemetry">
                 <div class="p-deck-readout">
                   ${
                     sandboxCtx?.chosenMode?.condition
                       ? `<div class="p-readout-primary">${esc(
                           String(sandboxCtx.chosenMode.condition)
                             .replace(/\s*\+\s*-\s*(\d+%)/g, ' and $1')
                             .replace(/\s*\+\s*/g, ' and ')
                         )}</div>`
                       : ''
                   }
                   <div class="p-readout-sub">
                     <span>${esc(modulatedCtx?.contextReadout?.modeLine || '')}</span>
                   </div>
                   ${
                     modulatedCtx?.tradeoffAlerts?.length
                       ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:4px;">
                            ${modulatedCtx.tradeoffAlerts
                              .map((al) => `<span class="p-badge mono ${al.tone === 'ok' ? 'p-cond-ok' : 'p-cond-warn'}" style="font-size:11px;">${esc(al.text)}</span>`)
                              .join('')}
                          </div>`
                       : ''
                   }
                 </div>
                 <div class="p-deck-signals">
                   ${capabilities.slice(0, 4).map((c) => `<span class="p-badge mono">${esc(c)}</span>`).join('')}
                   ${
                     sandboxCtx?.reactionCritDominant
                       ? `<span class="p-badge p-badge-gold mono" title="Lunar & Stellar reactions can CRIT and ignore standard Elemental DMG% Goblet & Furina Fanfare DMG%">Reaction CRIT · ATK/Scaler Goblet &gt; DMG%</span>`
                       : ''
                   }
                   ${(sandboxCtx?.conditionStatuses || [])
                     .map(
                       (cs) =>
                         `<span class="p-badge mono ${cs.active ? 'p-cond-ok' : 'p-cond-warn'}" title="${esc(cs.note)}">${esc(cs.label)}</span>`
                     )
                     .join('')}
                   ${
                     staticProfile?.nearestPeers?.length
                       ? `<span class="p-row-sub mono" style="font-size:11.5px;cursor:help;text-decoration:underline dotted rgba(212,175,55,0.38);text-underline-offset:3px;" title="Kit similarity score based on shared stat scaling, combat role, and team utility — useful for spotting comparable builds or teammate substitutes.">Similar Kits: ${staticProfile.nearestPeers.map((p) => `${esc(p.name)} ${Math.round(p.similarity * 100)}%`).join(' · ')}</span>`
                       : ''
                   }
                 </div>
               </div>
             </section>
             ${
               char.owned
                 ? (() => {
                     const renderLoadoutPills = () => {
                       const livePill = `<button type="button" class="p-loadout-pill mono ${!activeLoadout ? 'active' : ''}" data-p-loadout-sel="">Live Build</button>`;
                       const savedPills = savedLoadouts
                         .map((l) => {
                           const pr = resolveLoadoutProvenance(l, char.key, account);
                           const isSel = activeLoadout?.id === l.id;
                           const tagCls = pr.robbedCount > 0 ? 'is-robbed' : pr.onOwnerCount === pr.totalPieces && pr.totalPieces > 0 ? 'is-ok' : 'is-bag';
                           const tagTxt =
                             pr.robbedCount > 0
                               ? `${pr.robbedCount} robbed`
                               : pr.onOwnerCount === pr.totalPieces && pr.totalPieces > 0
                                 ? `${pr.onOwnerCount}/${pr.totalPieces} ✓`
                                 : `${pr.onOwnerCount}/${pr.totalPieces}`;
                           return `<button type="button" class="p-loadout-pill mono ${isSel ? 'active' : ''}" data-p-loadout-sel="${esc(l.id)}">
                             <span>${esc(l.name)}</span>
                             <span class="p-loadout-pill-tag ${tagCls}">${esc(tagTxt)}</span>
                           </button>`;
                         })
                         .join('');
                       const canSave = !readOnly && savedLoadouts.length < MAX_LOADOUTS_PER_CHAR && (liveArtifacts.length > 0 || Boolean(liveWeapon));
                       const saveBtn = !readOnly
                         ? `<button type="button" class="p-loadout-save mono" id="p-loadout-save" ${canSave ? '' : 'disabled'} title="${savedLoadouts.length >= MAX_LOADOUTS_PER_CHAR ? `Max ${MAX_LOADOUTS_PER_CHAR} loadouts reached` : 'Archive current equipped weapon & artifacts'}">+ Save Build (${savedLoadouts.length}/${MAX_LOADOUTS_PER_CHAR})</button>`
                         : '';
                       return `${livePill}${savedPills}${saveBtn}`;
                     };

                     const renderWeaponProv = () => {
                       if (!activeLoadout || !activeLoadout.weapon?.key || !activeProv?.weaponStatus) return '';
                       const wm = getWeaponMeta(activeLoadout.weapon.key);
                       const ws = activeProv.weaponStatus;
                       const wLabel = `${wm.name} Lv.${activeLoadout.weapon.level} R${activeLoadout.weapon.refinement}`;
                       if (ws.status === 'equipped') {
                         return `<span class="p-prov-badge is-ok mono">⚔ ${esc(wLabel)} · On ${esc(char.meta.name)} ✓</span>`;
                       }
                       if (ws.status === 'robbed') {
                         const hName = getCharacterMeta(ws.holderKey).name;
                         return `<button type="button" class="p-prov-badge is-robbed mono" data-p-prov-char="${esc(ws.holderKey)}" title="Jump to ${esc(hName)}">⚔ ${esc(wLabel)} · Held by ${esc(hName)} →</button>`;
                       }
                       return `<span class="p-prov-badge is-bag mono">⚔ ${esc(wLabel)} · In Vault</span>`;
                     };

                     const bannerHtml = activeLoadout && activeProv
                       ? `<div class="p-loadout-banner">
                            <div class="p-loadout-banner-info">
                              <div class="p-loadout-banner-title">
                                <strong class="text-gold">${esc(activeLoadout.name)}</strong>
                                <span class="mono muted" style="font-size:12px;">
                                  ${activeProv.onOwnerCount}/${activeProv.totalPieces} on ${esc(char.meta.name)}${activeProv.robbedCount ? ` · ${activeProv.robbedCount} robbed` : ''}${activeProv.bagCount ? ` · ${activeProv.bagCount} in Bag` : ''}
                                </span>
                              </div>
                              ${renderWeaponProv()}
                            </div>
                            <div class="p-loadout-banner-actions">
                              ${
                                !readOnly
                                  ? `<button type="button" class="p-btn p-btn-ghost p-btn-sm mono" id="p-loadout-rename">Rename</button>
                                     <button type="button" class="p-btn p-btn-ghost p-btn-sm mono" id="p-loadout-update" title="Overwrite this loadout with ${esc(char.meta.name)}'s current live gear">Update to Live</button>
                                     <button type="button" class="p-btn p-btn-ghost p-btn-sm mono" id="p-loadout-delete" style="color:var(--p-coral);">Delete</button>`
                                  : ''
                              }
                              <button type="button" class="p-btn p-btn-outline p-btn-sm mono" data-p-loadout-sel="">Back to Live</button>
                            </div>
                          </div>`
                       : '';

                     return `<section class="p-panel">
                      <div class="p-loadout-strip" role="region" aria-label="Saved Artifact Loadouts">
                        <span class="p-control-label mono" style="flex-shrink:0;">LOADOUTS</span>
                        <div class="p-loadout-pills">${renderLoadoutPills()}</div>
                      </div>
                      ${bannerHtml}
                      <div class="p-panel-head" style="flex-wrap:wrap;gap:8px 14px;">
                        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
                          <h2 class="p-panel-title">${activeLoadout ? `Archived Artifact Rolls · ${esc(activeLoadout.name)}` : 'Equipped Artifact Rolls'}</h2>
                          ${
                            combat?.wrvPct
                              ? `<span class="p-badge p-badge-mint mono ${wrvChanged ? 'is-changed' : ''}" title="Weighted Roll Value: artifact substat efficiency against this character's scaling stats (100% = top-tier rolls)">Artifact ${Math.round(combat.wrvPct)}% wRV</span>`
                              : ''
                          }
                          <span class="p-row-sub" style="font-size:12px;" title="Substat colors reflect ${esc(char.meta.name)}'s ${esc(roleLabel)} scaling: Gold = Primary, Mint = Secondary, Muted = Off-kit">
                            Scaled to ${esc(roleLabel)}
                          </span>
                        </div>
                        <div style="display:flex;gap:6px;flex-wrap:wrap;">
                          ${
                            activeSets.length
                              ? activeSets
                                  .map((s) => `<span class="p-badge p-badge-mint">${esc(splitPascalSet(s.setKey))} · ${esc(s.bonus)} (${s.count}/5)</span>`)
                                  .join('')
                              : sortedArts.length
                                ? '<span class="p-badge">Rainbow (No 2pc Set)</span>'
                                : '<span class="p-badge">No Artifacts Equipped</span>'
                          }
                        </div>
                      </div>
                      ${
                        sortedArts.length
                          ? `<div class="p-art-specimen-grid">
                        ${(() => {
                          const zeroEn = Boolean(staticProfile?.features?.zero_energy);
                          const scored = sortedArts.map((a, idx) => ({
                            art: a,
                            idx,
                            ...scoreEquippedArtifactPiece(a, substatWeights, char.meta, zeroEn)
                          }));
                          let weakestIdx = -1;
                          if (scored.length >= 3) {
                            let minRv = Infinity;
                            scored.forEach((sc, i) => {
                              if (sc.rvPct < minRv) {
                                minRv = sc.rvPct;
                                weakestIdx = i;
                              }
                            });
                          }
                          return scored
                            .map(({ art: a, idx, cv, rvPct, deadMainLabel }) => {
                              const icon = getArtifactIcon(a.setKey, a.slotKey);
                              const isOffPiece = activeSets.length > 0 && (setCounts[a.setKey] || 0) === 1;
                              const isWeakest = idx === weakestIdx;
                              const rar = Number(a.rarity || 5);
                              const slotCode = String(idx + 1).padStart(2, '0');
                              const slotName = String(a.slotKey || '').toUpperCase();
                              const setLabel = splitPascalSet(a.setKey);
                              const pStat = activeProv ? activeProv.pieceStatus.get(a.slotKey) : null;
                              const provHtml = pStat
                                ? pStat.status === 'equipped'
                                  ? `<div class="p-art-prov-row"><span class="p-prov-badge is-ok mono">On ${esc(char.meta.name)} ✓${pStat.leveledUp ? ' (Leveled)' : ''}</span></div>`
                                  : pStat.status === 'robbed'
                                    ? `<div class="p-art-prov-row"><button type="button" class="p-prov-badge is-robbed mono" data-p-prov-char="${esc(pStat.holderKey)}" title="Jump to ${esc(getCharacterMeta(pStat.holderKey).name)}">Held by ${esc(getCharacterMeta(pStat.holderKey).name)} →</button></div>`
                                    : `<div class="p-art-prov-row"><span class="p-prov-badge is-bag mono">In Bag (Unequipped)</span></div>`
                                : '';
                              const subsHtml = (a.substats || [])
                                .map((s) => {
                                  const rel = classifySubstatRelevance(s, substatWeights);
                                  const tierChanged = Boolean(prevSnap && prevSnap.subTiers?.[s.key] && prevSnap.subTiers[s.key] !== rel.tier);
                                  const { rolls } = estimateSubstatRolls(s.key, s.value);
                                  const pips = '•'.repeat(rolls);
                                  const isPct = String(s.key || '').endsWith('_');
                                  return `
                                    <div class="p-art-sub-row ${tierChanged ? 'is-changed' : ''}" data-stat-relevance="${rel.tier}"${rel.isStandout ? ' data-stat-standout="true"' : ''}>
                                      <span class="p-art-sub-name">${esc(formatStatKey(s.key))}</span>
                                      <span class="p-art-sub-pips" title="Est. ${rolls} roll${rolls > 1 ? 's' : ''}">${pips}</span>
                                      <span class="p-art-sub-val mono">+${s.value}${isPct ? '%' : ''}</span>
                                    </div>`;
                                })
                                .join('');
                              return `
                                <article class="p-art-specimen ${isWeakest ? 'is-weakest' : ''} ${deadMainLabel ? 'is-dead-main' : ''}" data-rarity="${rar}">
                                  <div class="p-art-spec-head">
                                    <span class="mono p-art-spec-idx">${slotCode} · ${esc(slotName)}</span>
                                    <span class="mono text-gold">+${a.level ?? 20}</span>
                                  </div>
                                  ${provHtml}
                                  <div class="p-art-spec-main">
                                    ${icon ? `<img src="${esc(icon)}" alt="${esc(slotName)}" class="p-art-spec-icon" loading="lazy" />` : ''}
                                    <div style="min-width:0;flex:1;">
                                      <div class="p-art-spec-mainstat">${esc(formatStatKey(a.mainStatKey))}</div>
                                      <button type="button" class="p-art-spec-setlink" data-p-artset="${esc(setLabel)}" title="Inspect ${esc(setLabel)}">${esc(setLabel)} →</button>
                                    </div>
                                  </div>
                                  ${
                                    deadMainLabel || isOffPiece || isWeakest
                                      ? `<div class="p-art-spec-stamps">
                                           ${deadMainLabel ? `<span class="p-stamp p-stamp-coral mono">${esc(deadMainLabel)}</span>` : ''}
                                           ${isOffPiece ? `<span class="p-stamp mono">OFF-PIECE</span>` : ''}
                                           ${isWeakest ? `<span class="p-stamp p-stamp-amber mono">UPGRADE TARGET</span>` : ''}
                                         </div>`
                                      : ''
                                  }
                                  <div class="p-art-spec-subs">${subsHtml || '<div class="muted" style="font-size:12px;">No substats</div>'}</div>
                                  <div class="p-art-spec-foot mono">
                                    <span>${cv.toFixed(1)} CV</span>
                                    <span class="${rvPct >= 450 ? 'text-mint' : rvPct >= 260 ? 'text-gold' : 'muted'}">${rvPct}% RV</span>
                                  </div>
                                </article>`;
                            })
                            .join('');
                        })()}
                      </div>`
                          : `<div class="muted" style="font-size:13px;padding:12px 0;">No artifacts currently equipped on ${esc(char.meta.name)}.${savedLoadouts.length ? ' Select a saved loadout above to trace where your pieces went.' : ''}</div>`
                      }
                    </section>`;
                   })()
                 : ''
             }

             <section class="p-panel">
               <div class="p-panel-head" style="flex-wrap:wrap;gap:8px;">
                 <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
                   <h2 class="p-panel-title">Recommended Artifact Sets</h2>
                   <span class="p-badge p-badge-mint mono" title="Derived from character talents and A1/A4 passives">Scales off: ${esc(scalingStatsList.join(' · '))}</span>
                 </div>
                 <span class="p-badge mono">${esc(roleLabel)}</span>
               </div>
               <div class="p-rec-set-grid">
                 ${recSets
                   .map((rec, rIdx) => {
                     const lookupName = extractArtifactSetLookupName(rec.set);
                     const setIcon = getArtifactIcon(lookupName, 'flower');
                     const setChanged = Boolean(prevSnap && prevSnap.sets?.[rIdx] !== rec.set);
                     return `
                     <button type="button" class="p-rec-set-card ${rIdx === 0 ? 'is-bis-slab' : ''} ${setChanged ? 'is-changed' : ''}" data-p-artset="${esc(rec.set)}">
                       <span class="p-rec-idx mono">${String(rIdx + 1).padStart(2, '0')}</span>
                       ${setIcon ? `<img src="${esc(setIcon)}" alt="" class="p-rec-set-icon" loading="lazy" />` : ''}
                       <div style="min-width:0;flex:1;">
                         <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;">
                           <div class="p-row-title">${esc(rec.set)}</div>
                           ${rec.lensTag ? `<span class="p-badge mono p-rec-lens-tag">${esc(rec.lensTag)}</span>` : ''}
                         </div>
                         <div class="p-row-sub">${esc(rec.note)}</div>
                         ${rec.nonStackingNote ? `<div class="text-gold" style="font-size:11px;margin-top:4px;">${esc(rec.nonStackingNote)}</div>` : ''}
                       </div>
                     </button>`;
                   })
                   .join('')}
               </div>
               <div class="p-callout-note">
                 <strong>Work with what you have:</strong> Set bonuses help, but an <strong>effective main stat on an off-piece always beats a dead main stat on an on-piece</strong> (e.g., ${esc(formatMainStatExample(char, combat?.kitAnalysis, kitScaling, substatWeights, sandboxCtx))}).
               </div>
             </section>

             <section class="p-panel">
               <div class="p-panel-head">
                 <h2 class="p-panel-title">Build Targets</h2>
               </div>
               <form id="p-target-form" style="display:flex;flex-wrap:wrap;gap:12px;align-items:flex-end;">
                 <label class="proto-field" style="min-width:140px;">
                   <span>Status</span>
                   <select name="status" class="proto-select" ${disabled}>
                     ${['Active Prefarm', 'Built', 'Backlog', 'Archived']
                       .map((s) => `<option value="${s}" ${char.status === s ? 'selected' : ''}>${s}</option>`)
                       .join('')}
                   </select>
                 </label>
                 <label class="proto-field" style="width:90px;">
                   <span>Target Lv</span>
                   <input type="number" name="targetLevel" min="1" max="100" value="${char.targetLevel || 90}" class="p-input mono" ${disabled} />
                 </label>
                 <label class="proto-field" style="width:68px;">
                   <span>Target A</span>
                   <input type="number" name="targetA" min="1" max="10" value="${targetTalDefaults[0]}" class="p-input mono" ${disabled} />
                 </label>
                 <label class="proto-field" style="width:68px;">
                   <span>Target E</span>
                   <input type="number" name="targetE" min="1" max="10" value="${targetTalDefaults[1]}" class="p-input mono" ${disabled} />
                 </label>
                 <label class="proto-field" style="width:68px;">
                   <span>Target Q</span>
                   <input type="number" name="targetQ" min="1" max="10" value="${targetTalDefaults[2]}" class="p-input mono" ${disabled} />
                 </label>
                 <label class="proto-field" style="width:88px;">
                   <span>Priority #</span>
                   <input type="number" name="priorityRank" min="1" max="99" value="${char.priorityRank || ''}" class="p-input mono" ${disabled} />
                 </label>
                 ${!readOnly ? '<button type="submit" id="p-save-target-btn" class="p-btn p-btn-primary">Save Target</button>' : ''}
               </form>
             </section>`
      }
  `;

    if (state.dossierTab === 'kit' && !kitData) {
      ensureCharacterKitAndStats(char.key).then((loaded) => {
        if (loaded && state.inspectedCharKey === char.key && state.dossierTab === 'kit') {
          renderRosterView(container, account);
        }
      });
    }

    container.querySelectorAll('[data-p-dtab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.dossierTab = btn.dataset.pDtab;
        renderRosterView(container, account);
      });
    });

    const kitTabs = [...container.querySelectorAll('[data-kit-tab]')];
    kitTabs.forEach((btn, idx) => {
      btn.addEventListener('click', () => {
        state.kitSectionFilter = btn.dataset.kitTab;
        renderRosterView(container, account);
      });
      btn.addEventListener('keydown', (e) => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault();
        const nextIdx = e.key === 'ArrowRight' ? (idx + 1) % kitTabs.length : (idx - 1 + kitTabs.length) % kitTabs.length;
        state.kitSectionFilter = kitTabs[nextIdx].dataset.kitTab;
        renderRosterView(container, account);
        container.querySelector(`[data-kit-tab="${state.kitSectionFilter}"]`)?.focus();
      });
    });

    container.querySelectorAll('[data-kit-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.kitTextMode = btn.dataset.kitMode;
        renderRosterView(container, account);
      });
    });

    container.querySelectorAll('[data-p-lens]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.buildLensByChar[char.key] = btn.dataset.pLens;
        if (btn.dataset.pModeid) state.activeModeByChar[char.key] = btn.dataset.pModeid;
        else delete state.activeModeByChar[char.key];
        renderRosterView(container, account);
      });
    });

    container.querySelectorAll('[data-p-deploy]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.deploymentMode = btn.dataset.pDeploy;
        renderRosterView(container, account);
      });
    });

    container.querySelectorAll('[data-p-furina]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.withFurinaByChar[char.key] = !withFurina;
        renderRosterView(container, account);
      });
    });

    container.querySelectorAll('[data-p-scen]').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.scenarioMode = btn.dataset.pScen;
        renderRosterView(container, account);
      });
    });

    container.querySelectorAll('[data-p-artset]').forEach((btn) => {
      btn.addEventListener('click', () => openArtifactSetInspector(btn.dataset.pArtset, btn));
    });

    // Artifact Loadouts & Piece Provenance handlers
    const persistLoadoutWallet = async (nextWallet, toastMsg) => {
      account.wallet = nextWallet;
      renderRosterView(container, account);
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

    container.querySelectorAll('[data-p-loadout-sel]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const lid = btn.dataset.pLoadoutSel || '';
        if (lid) state.selectedLoadoutByChar[char.key] = lid;
        else delete state.selectedLoadoutByChar[char.key];
        renderRosterView(container, account);
      });
    });

    container.querySelectorAll('[data-p-prov-char]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetChar = btn.dataset.pProvChar;
        if (!targetChar) return;
        state.inspectedCharKey = targetChar;
        renderRosterView(container, account);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });

    const openProtoDialog = ({
      title,
      message = '',
      inputLabel = '',
      inputValue = '',
      inputPlaceholder = '',
      confirmLabel = 'Confirm',
      danger = false,
      onConfirm
    }) => {
      const prevFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      const backdrop = document.createElement('div');
      backdrop.className = 'p-modal-backdrop';
      backdrop.innerHTML = `
        <div class="p-modal p-dialog-modal" role="dialog" aria-modal="true" aria-labelledby="p-dlg-title">
          <div class="p-modal-head">
            <h2 id="p-dlg-title">${esc(title)}</h2>
            <button type="button" class="p-btn p-btn-ghost p-btn-sm" data-dlg-close aria-label="Close">Close</button>
          </div>
          <form class="p-modal-body" id="p-dlg-form">
            ${message ? `<p class="muted" style="margin:0;font-size:13.5px;line-height:1.5;">${esc(message)}</p>` : ''}
            ${
              inputLabel
                ? `<label class="proto-field">
                     <span>${esc(inputLabel)}</span>
                     <input id="p-dlg-input" type="text" maxlength="36" placeholder="${esc(inputPlaceholder)}" value="${esc(inputValue)}" required />
                   </label>`
                : ''
            }
            <div class="p-modal-foot" style="gap:8px;margin-top:4px;">
              <button type="button" class="p-btn p-btn-outline p-btn-sm" data-dlg-close>Cancel</button>
              <button type="submit" class="p-btn ${danger ? 'p-btn-danger' : 'p-btn-primary'} p-btn-sm">${esc(confirmLabel)}</button>
            </div>
          </form>
        </div>
      `;
      document.body.appendChild(backdrop);

      const close = () => {
        document.removeEventListener('keydown', onKey);
        backdrop.remove();
        prevFocus?.focus?.();
      };
      const onKey = (ev) => {
        if (ev.key === 'Escape') {
          ev.preventDefault();
          close();
        }
      };
      document.addEventListener('keydown', onKey);
      backdrop.addEventListener('click', (ev) => {
        if (ev.target === backdrop) close();
      });
      backdrop.querySelectorAll('[data-dlg-close]').forEach((b) => b.addEventListener('click', close));

      const inp = backdrop.querySelector('#p-dlg-input');
      if (inp) {
        inp.focus();
        inp.select();
      } else {
        backdrop.querySelector('button[type="submit"]')?.focus();
      }

      backdrop.querySelector('#p-dlg-form')?.addEventListener('submit', async (ev) => {
        ev.preventDefault();
        const val = inp ? inp.value.trim() : true;
        close();
        await onConfirm?.(val);
      });
    };

    document.getElementById('p-loadout-save')?.addEventListener('click', () => {
      if (readOnly) return;
      const defaultName = activeSets.length
        ? `${activeSets[0].count >= 4 ? '4pc' : '2pc'} ${splitPascalSet(activeSets[0].setKey).split(' ')[0]}`
        : `Loadout ${savedLoadouts.length + 1}`;
      const gearTxt = liveWeapon
        ? `equipped weapon and ${liveArtifacts.length} artifact${liveArtifacts.length === 1 ? '' : 's'}`
        : `${liveArtifacts.length} equipped artifact${liveArtifacts.length === 1 ? '' : 's'}`;
      openProtoDialog({
        title: `Save ${char.meta.name} Build`,
        message: `Save ${char.meta.name}'s ${gearTxt} as a loadout so you can track where each piece goes after future swaps.`,
        inputLabel: 'Loadout Name',
        inputValue: defaultName,
        inputPlaceholder: 'e.g. HP-centric build',
        confirmLabel: 'Save Build',
        onConfirm: async (chosen) => {
          const cleanName = String(chosen || '').trim() || defaultName;
          try {
            const liveCombat = activeLoadout
              ? computeCharacterCombatStats(char, liveWeapon, liveArtifacts, kitData, liveWeapon ? getWeaponStats(liveWeapon.key) : null, effectiveExplicitLens, sandboxCtx?.effectiveSubstatWeights || null)
              : combat;
            const snap = createLoadoutSnapshot({ name: cleanName, weapon: liveWeapon, artifacts: liveArtifacts, combat: liveCombat });
            const nextWallet = upsertCharLoadout(account, char.key, snap);
            state.selectedLoadoutByChar[char.key] = snap.id;
            await persistLoadoutWallet(nextWallet, `Saved "${snap.name}" for ${char.meta.name}`);
          } catch (err) {
            showToast(err.message, { isError: true });
          }
        }
      });
    });

    document.getElementById('p-loadout-rename')?.addEventListener('click', () => {
      if (readOnly || !activeLoadout) return;
      openProtoDialog({
        title: 'Rename Loadout',
        inputLabel: 'Loadout Name',
        inputValue: activeLoadout.name,
        inputPlaceholder: 'Enter loadout name',
        confirmLabel: 'Save Name',
        onConfirm: async (nextName) => {
          if (!nextName) return;
          try {
            const nextWallet = renameCharLoadout(account, char.key, activeLoadout.id, nextName);
            await persistLoadoutWallet(nextWallet, `Renamed loadout to "${nextName}"`);
          } catch (err) {
            showToast(err.message, { isError: true });
          }
        }
      });
    });

    document.getElementById('p-loadout-update')?.addEventListener('click', () => {
      if (readOnly || !activeLoadout) return;
      openProtoDialog({
        title: `Update "${activeLoadout.name}"?`,
        message: `Overwrite this saved loadout with ${char.meta.name}'s current live equipped weapon and ${liveArtifacts.length} artifact${liveArtifacts.length === 1 ? '' : 's'}?`,
        confirmLabel: 'Overwrite with Live',
        onConfirm: async () => {
          try {
            const liveCombat = computeCharacterCombatStats(char, liveWeapon, liveArtifacts, kitData, liveWeapon ? getWeaponStats(liveWeapon.key) : null, effectiveExplicitLens, sandboxCtx?.effectiveSubstatWeights || null);
            const snap = createLoadoutSnapshot({ id: activeLoadout.id, name: activeLoadout.name, weapon: liveWeapon, artifacts: liveArtifacts, combat: liveCombat });
            const nextWallet = upsertCharLoadout(account, char.key, snap);
            await persistLoadoutWallet(nextWallet, `Updated "${snap.name}" to current live build`);
          } catch (err) {
            showToast(err.message, { isError: true });
          }
        }
      });
    });

    document.getElementById('p-loadout-delete')?.addEventListener('click', () => {
      if (readOnly || !activeLoadout) return;
      openProtoDialog({
        title: `Delete "${activeLoadout.name}"?`,
        message: 'This removes the archived build snapshot from your account. Your live equipped artifacts are unaffected.',
        confirmLabel: 'Delete Loadout',
        danger: true,
        onConfirm: async () => {
          const nextWallet = deleteCharLoadout(account, char.key, activeLoadout.id);
          delete state.selectedLoadoutByChar[char.key];
          await persistLoadoutWallet(nextWallet, `Deleted "${activeLoadout.name}"`);
        }
      });
    });

    container.querySelectorAll('[data-p-open-weapon-rank]').forEach((btn) => {
      btn.addEventListener('click', () =>
        openCharacterWeaponRankingModal({ char, staticProfile, sandboxCtx, kitData, account, recSets }, btn)
      );
    });
    container.querySelectorAll('[data-p-jump-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.dataset.pJumpView;
        const navBtn = document.querySelector(`[data-pview="${target}"]`);
        if (navBtn) navBtn.click();
      });
    });

    document.getElementById('p-back-roster')?.addEventListener('click', () => {
      withViewTransition(() => {
        state.inspectedCharKey = null;
        renderRosterView(container, account);
      });
    });
    document.getElementById('p-target-form')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (readOnly) return;
      const saveBtn = document.getElementById('p-save-target-btn');
      const fd = new FormData(e.target);
      const updated = {
        ...char,
        owned: true,
        status: fd.get('status'),
        targetLevel: Number(fd.get('targetLevel') || 90),
        targetTalents: [
          Number(fd.get('targetA') || 9),
          Number(fd.get('targetE') || 9),
          Number(fd.get('targetQ') || 9)
        ],
        priorityRank: fd.get('priorityRank') ? Number(fd.get('priorityRank')) : null
      };
      if (saveBtn) {
        saveBtn.disabled = true;
        saveBtn.textContent = 'Saving...';
      }
      try {
        if (!state.isPreviewDemo) {
          await upsertRosterRow(state.sessionUser, char.key, updated);
        }
        const idx = (account.characters || []).findIndex((c) => c.key === char.key);
        if (idx >= 0) account.characters[idx] = updated;
        else account.characters = [...(account.characters || []), updated];
        showToast(`Saved ${char.meta.name}`);
      } catch (err) {
        showToast(`Save failed: ${err.message}`);
      } finally {
        if (saveBtn) {
          saveBtn.disabled = false;
          saveBtn.textContent = 'Save Target';
        }
      }
    });
    return;
  }

  const elements = ['All', 'Pyro', 'Hydro', 'Electro', 'Cryo', 'Anemo', 'Geo', 'Dendro'];
  const ownershipTabs = [
    { id: 'owned', label: 'Owned' },
    { id: 'all', label: 'All' },
    { id: 'unowned', label: 'Unowned' }
  ];

  const rosterOwnershipTabs = [
    { id: 'all', label: 'All' },
    { id: 'owned', label: 'Owned' },
    { id: 'unowned', label: 'Unowned' }
  ];
  const rosterRarityTabs = ['All', '5★', '4★'];
  if (!state.rosterRarity) state.rosterRarity = 'All';

  container.innerHTML = `
    <div class="p-toolbar p-armory-toolbar">
      <div class="p-armory-filter-bar">
        <div class="p-filter-cluster">
          <span class="p-filter-lbl mono">OWNERSHIP</span>
          <div class="p-filter-pills" role="group" aria-label="Ownership filter">
            ${rosterOwnershipTabs
              .map(
                (o) =>
                  `<button type="button" class="p-pill-btn ${state.rosterOwnership === o.id ? 'active' : ''}" data-p-own="${o.id}" aria-pressed="${state.rosterOwnership === o.id}">${o.label}</button>`
              )
              .join('')}
          </div>
        </div>
        <div class="p-filter-cluster">
          <span class="p-filter-lbl mono">RARITY</span>
          <div class="p-filter-pills" role="group" aria-label="Rarity filter">
            ${rosterRarityTabs
              .map(
                (r) =>
                  `<button type="button" class="p-pill-btn ${state.rosterRarity === r ? 'active' : ''}" data-p-rrar="${r}" aria-pressed="${state.rosterRarity === r}">${r}</button>`
              )
              .join('')}
          </div>
        </div>
        <div class="p-filter-cluster">
          <span class="p-filter-lbl mono">ELEMENT</span>
          <div class="p-filter-pills" role="group" aria-label="Element filter">
            ${elements
              .map(
                (el) =>
                  `<button type="button" class="p-pill-btn ${state.rosterElement === el ? 'active' : ''}" data-p-el="${el}" aria-pressed="${state.rosterElement === el}">${el}</button>`
              )
              .join('')}
          </div>
        </div>
      </div>
      <input type="search" id="p-roster-search" class="proto-search" style="max-width:240px;" placeholder="Filter characters..." aria-label="Filter characters" value="${esc(state.rosterSearch)}" />
    </div>

    <div id="p-roster-grid" class="p-roster-grid"></div>
  `;

  const renderRosterCards = () => {
    const grid = document.getElementById('p-roster-grid');
    if (!grid) return;
    const filtered = chars
      .filter((c) => {
        if (state.rosterOwnership === 'owned') return c.owned;
        if (state.rosterOwnership === 'unowned') return !c.owned;
        return true;
      })
      .filter((c) => {
        if (state.rosterRarity === '5★') return Number(c.meta.rarity) === 5;
        if (state.rosterRarity === '4★') return Number(c.meta.rarity) === 4;
        return true;
      })
      .filter((c) => state.rosterElement === 'All' || c.meta.element === state.rosterElement)
      .filter((c) => matchesCharacterQuery(c.key, c.meta.name, state.rosterSearch))
      .sort((a, b) => Number(b.owned) - Number(a.owned) || (b.level || 0) - (a.level || 0) || a.meta.name.localeCompare(b.meta.name));

    grid.innerHTML = filtered.length
      ? filtered
          .map((c, idx) => {
            const elAttr = String(c.meta.element || '').toLowerCase();
            const isTarget = c.status === 'Active Prefarm' || prefarmSet.has(c.key);
            const tal = c.talent
              ? [c.talent.auto || 1, c.talent.skill || 1, c.talent.burst || 1]
              : Array.isArray(c.talents)
                ? c.talents
                : [1, 1, 1];
            const isCrowned = c.owned && tal.some((v) => Number(v) >= 10);
            const isBuilt = c.owned && Number(c.level || 0) >= 80 && (c.equippedArtifacts || []).length >= 4 && Boolean(c.equippedWeapon);
            const isInStorage = c.owned && (Number(c.level || 0) <= 40 || (!c.equippedWeapon && !(c.equippedArtifacts || []).length));
            const frameCode = `${String(idx + 1).padStart(2, '0')}A`;
            const wearTag = isTarget
              ? '<span class="p-char-wear-tag is-mint mono">PREFARM</span>'
              : isCrowned
                ? '<span class="p-char-wear-tag is-gold mono">CROWNED</span>'
                : isBuilt
                  ? '<span class="p-char-wear-tag is-mint mono">READY</span>'
                  : isInStorage
                    ? '<span class="p-char-wear-tag is-storage mono">IN STORAGE</span>'
                    : '';
            const overprintStamp = isInStorage
              ? '<span class="p-overprint-stamp is-storage mono" aria-hidden="true">IN STORAGE</span>'
              : '';
            return `
            <button type="button" class="p-char-tile p-char-accession ${c.owned ? '' : 'is-unowned'} ${isInStorage ? 'is-in-storage' : ''}" data-el="${esc(elAttr)}" data-rarity="${c.meta.rarity || 4}" data-p-char="${esc(c.key)}">
              ${c.owned ? `<span class="p-char-scale-ghost mono" aria-hidden="true">${c.level || 1}</span>` : ''}
              ${overprintStamp}
              <div class="p-char-acc-top mono">
                <span class="p-char-frame-idx">${frameCode}</span>
                ${!isInStorage ? wearTag : ''}
              </div>
              ${renderAssetIcon('characters', c.key, c.meta.name, '')}
              <span class="p-char-name">${esc(c.meta.name)}</span>
              <span class="p-char-sub mono">${c.owned ? `LV.${c.level || 1} · C${c.constellation || 0}` : 'UNOWNED'}</span>
            </button>`;
          })
          .join('')
      : '<div class="p-panel muted" style="grid-column:1/-1;">No characters match your current filter.</div>';

    grid.querySelectorAll('[data-p-char]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const avatar = btn.querySelector('.asset-wrap');
        const nameEl = btn.querySelector('.p-char-name');
        if (avatar) avatar.style.viewTransitionName = 'hero-portrait';
        if (nameEl) nameEl.style.viewTransitionName = 'hero-name';
        withViewTransition(() => {
          state.inspectedCharKey = btn.dataset.pChar;
          renderRosterView(container, account);
        });
      });
    });
    attachCardTilt(grid);
  };

  renderRosterCards();

  container.querySelectorAll('[data-p-own]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.rosterOwnership = btn.dataset.pOwn;
      container.querySelectorAll('[data-p-own]').forEach((b) => {
        const active = b.dataset.pOwn === state.rosterOwnership;
        b.classList.toggle('active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      renderRosterCards();
    });
  });
  container.querySelectorAll('[data-p-rrar]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.rosterRarity = btn.dataset.pRrar;
      container.querySelectorAll('[data-p-rrar]').forEach((b) => {
        const active = b.dataset.pRrar === state.rosterRarity;
        b.classList.toggle('active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      renderRosterCards();
    });
  });
  container.querySelectorAll('[data-p-el]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.rosterElement = btn.dataset.pEl;
      container.querySelectorAll('[data-p-el]').forEach((b) => {
        const active = b.dataset.pEl === state.rosterElement;
        b.classList.toggle('active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      renderRosterCards();
    });
  });
  const debouncedRosterRender = debounce(renderRosterCards, 110);
  document.getElementById('p-roster-search')?.addEventListener('input', (e) => {
    state.rosterSearch = e.target.value;
    debouncedRosterRender();
  });
}

/* ---------- View 4: Armory (Filter Pills + Visual Cards + Inspector Modal) ---------- */
function formatWeaponSubstat(subKey, subVal) {
  if (!subKey) return '—';
  const label = formatStatKey(subKey);
  return subKey === 'eleMas' ? `${label} ${subVal}` : `${label} ${subVal}%`;
}

async function openCharacterWeaponRankingModal({ char, staticProfile, sandboxCtx, kitData, account, recSets = [] }, triggerEl = null) {
  const modal = document.getElementById('proto-weapon-modal');
  const titleEl = document.getElementById('proto-weapon-title');
  const bodyEl = document.getElementById('proto-weapon-body');
  if (!modal || !bodyEl) return;
  modal.classList.remove('is-file-drawer');
  if (modal._drawerKeyHandler) {
    document.removeEventListener('keydown', modal._drawerKeyHandler);
    modal._drawerKeyHandler = null;
  }

  const weaponsIndex = getWeaponsIndex();
  const ownedWeapons = account?.weapons || [];
  const artSetCounts = {};
  for (const a of char.artifacts || []) {
    if (a?.setKey) artSetCounts[a.setKey] = (artSetCounts[a.setKey] || 0) + 1;
  }
  const eqFourPc = Object.entries(artSetCounts).find(([, cnt]) => cnt >= 4)?.[0] || '';
  const topRecSet = String(recSets?.[0]?.set || '').replace(/^\s*4pc\s+/i, '');
  const activeSetKey = eqFourPc || topRecSet;
  const FLAT_ATK_BUFFERS = new Set(['Bennett', 'KujouSara', 'Iansan', 'Nicole']);
  const hasFlatAtkBuffer =
    (account?.teams || []).some((t) => {
      const members = Array.isArray(t?.members) ? t.members : [];
      return members.includes(char.key) && members.some((m) => m !== char.key && FLAT_ATK_BUFFERS.has(m));
    }) ||
    (Array.isArray(state.synergyTeamSlots) && state.synergyAnchorKey === char.key && state.synergyTeamSlots.some((m) => FLAT_ATK_BUFFERS.has(m)));
  const teamMembers = new Set();
  for (const t of account?.teams || []) {
    const members = Array.isArray(t?.members) ? t.members : [];
    if (members.includes(char.key)) {
      for (const m of members) if (m && m !== char.key) teamMembers.add(m);
    }
  }
  if (Array.isArray(state.synergyTeamSlots) && state.synergyAnchorKey === char.key) {
    for (const m of state.synergyTeamSlots) if (m && m !== char.key) teamMembers.add(m);
  }
  const teamElements = [...teamMembers].map((m) => getCharacterMeta(m)?.element).filter(Boolean);
  const ranked = rankWeaponsByVector(char.meta, staticProfile, sandboxCtx, weaponsIndex, ownedWeapons, kitData, {
    activeSetKey,
    hasFlatAtkBuffer,
    teamElements,
    constellation: Number(char.constellation || 0)
  });
  const sigWeapon = ranked.find((w) => w.isSignature) || null;
  const baselineWeapon = ranked.find((w) => w.isF2pBaseline) || null;
  const equippedKey = char.equippedWeapon?.key || '';
  const activeModeLabel = sandboxCtx?.chosenMode?.label || sandboxCtx?.activeLens || 'Default Role';

  let ownershipFilter = 'all'; // 'all' | 'owned'
  let rarityFilter = 'all'; // 'all' | '5' | '4'

  if (titleEl) titleEl.textContent = `${char.meta.name} · Weapon Rankings`;
  modal.querySelector('.p-modal')?.classList.remove('is-compact');
  modal._openModal ? modal._openModal(triggerEl) : (modal.hidden = false);

  const renderRankingList = () => {
    const filtered = ranked.filter((w) => {
      if (ownershipFilter === 'owned' && !w.owned) return false;
      if (rarityFilter === '5' && w.rarity !== 5) return false;
      if (rarityFilter === '4' && w.rarity !== 4) return false;
      return true;
    });
    const ownedCount = ranked.filter((w) => w.owned).length;

    bodyEl.innerHTML = `
      <div class="p-weprank-head">
        <div class="p-weprank-ctx">
          <span class="p-badge p-badge-gold mono">${esc(char.meta.weaponType)}</span>
          <span class="p-row-sub">Ranked for <strong>${esc(activeModeLabel)}</strong> (${esc(sandboxCtx?.deploymentMode?.shortLabel || 'Abyss')})</span>
        </div>
        <div class="p-weprank-filters">
          <div class="p-lens-pills" role="group" aria-label="Ownership Filter">
            <button type="button" class="p-pill-btn ${ownershipFilter === 'all' ? 'active' : ''}" data-wr-own="all">All (${ranked.length})</button>
            <button type="button" class="p-pill-btn ${ownershipFilter === 'owned' ? 'active' : ''}" data-wr-own="owned">Owned (${ownedCount})</button>
          </div>
          <div class="p-lens-pills" role="group" aria-label="Rarity Filter">
            <button type="button" class="p-pill-btn ${rarityFilter === 'all' ? 'active' : ''}" data-wr-rar="all">All ★</button>
            <button type="button" class="p-pill-btn ${rarityFilter === '5' ? 'active' : ''}" data-wr-rar="5">5★</button>
            <button type="button" class="p-pill-btn ${rarityFilter === '4' ? 'active' : ''}" data-wr-rar="4">4★</button>
          </div>
        </div>
      </div>

      ${
        sigWeapon
          ? `<button type="button" class="p-weprank-sig" data-wr-inspect="${esc(sigWeapon.key)}">
               <div class="p-weprank-sig-left">
                 ${renderAssetIcon('weapons', sigWeapon.key, sigWeapon.name, 'icon-md')}
                 <div>
                   <div class="p-weprank-sig-title">
                     <span class="p-badge p-badge-gold mono">Signature</span>
                     <strong>${esc(sigWeapon.name)}</strong>
                     ${sigWeapon.key === equippedKey ? '<span class="p-badge mono text-mint">Equipped</span>' : ''}
                     ${sigWeapon.overcapWarning ? `<span class="p-badge p-badge-amber mono" title="${esc(sigWeapon.overcapWarning)}">CR Overcap</span>` : ''}
                   </div>
                   <div class="p-row-sub mono">${sigWeapon.baseAtk} ATK · ${esc(sigWeapon.substat || 'None')} ${esc(sigWeapon.substatValue || '')}${sigWeapon.reasons.length ? ` · ${esc(sigWeapon.reasons.join(' · '))}` : ''}</div>
                   ${sigWeapon.signatureNote ? `<div class="p-row-sub text-gold" style="margin-top:3px;font-size:11.5px;">${esc(sigWeapon.signatureNote)}</div>` : ''}
                   ${sigWeapon.overcapWarning ? `<div class="p-row-sub text-gold" style="margin-top:3px;font-size:11.5px;">${esc(sigWeapon.overcapWarning)}</div>` : ''}
                 </div>
               </div>
               <span class="p-twopc-owned mono ${sigWeapon.owned ? 'has-pair' : ''}">${
                 sigWeapon.owned
                   ? `Lv.${sigWeapon.ownedCopies[0].level || 1} R${sigWeapon.ownedCopies[0].refinement || 1}`
                   : 'Unowned'
               }</span>
             </button>`
          : ''
      }

      <div class="p-weprank-list">
        ${
          filtered.length
            ? filtered
                .map((w, idx) => {
                  const isEquipped = w.key === equippedKey;
                  const topCopy = w.ownedCopies?.[0] || null;
                  const holder = topCopy?.location && topCopy.location !== char.key ? getCharacterMeta(topCopy.location).name : '';
                  const ownLabel = isEquipped
                    ? `Equipped · R${topCopy?.refinement || char.equippedWeapon?.refinement || 1}`
                    : topCopy
                      ? `Lv.${topCopy.level || 1} R${topCopy.refinement || 1}${holder ? ` (${holder})` : ''}`
                      : 'Unowned';
                  const relPct = Number.isFinite(w.relativePct) ? w.relativePct : 100;
                  const barPct = Math.max(12, Math.min(100, Math.round(((relPct - 65) / 65) * 100)));
                  const pctTone = w.isF2pBaseline ? 'text-gold' : relPct >= 106 ? 'text-mint' : relPct < 96 ? 'muted' : '';
                  return `
                    <button type="button" class="p-weprank-row ${w.isSignature ? 'is-sig' : ''} ${w.isF2pBaseline ? 'is-baseline' : ''} ${!w.owned ? 'is-unowned' : ''}" data-wr-inspect="${esc(w.key)}">
                      <div class="p-weprank-row-left">
                        <span class="p-weprank-num mono">#${idx + 1}</span>
                        ${renderAssetIcon('weapons', w.key, w.name, 'icon-sm')}
                        <div class="p-weprank-info">
                          <div class="p-weprank-name">
                            <span>${esc(w.name)}</span>
                            <span class="mono text-gold" style="font-size:11.5px;">${w.rarity}★</span>
                            ${w.isSignature ? '<span class="p-badge p-badge-gold mono" style="font-size:10px;padding:1px 6px;">Signature</span>' : ''}
                            ${w.isF2pBaseline ? '<span class="p-badge p-badge-mint mono" style="font-size:10px;padding:1px 6px;">F2P Baseline</span>' : ''}
                            ${isEquipped ? '<span class="p-badge mono text-mint" style="font-size:10px;padding:1px 6px;">Equipped</span>' : ''}
                            ${w.overcapWarning ? `<span class="p-badge p-badge-amber mono" style="font-size:10px;padding:1px 6px;" title="${esc(w.overcapWarning)}">CR Overcap</span>` : ''}
                          </div>
                          <div class="p-row-sub mono" style="font-size:11.5px;">${w.baseAtk} ATK · ${esc(w.substat || '—')} ${esc(w.substatValue || '')}${w.reasons.length ? ` · ${esc(w.reasons.join(' · '))}` : ''}</div>
                          <div class="p-weprank-bar-wrap" aria-hidden="true">
                            <span class="p-weprank-bar"><i class="${w.isF2pBaseline ? 'is-baseline' : relPct >= 106 ? 'is-top' : ''}" style="width:${barPct}%;"></i></span>
                            <span class="p-weprank-pct mono ${pctTone}">${relPct}%</span>
                          </div>
                        </div>
                      </div>
                      <span class="p-twopc-owned mono ${w.owned ? 'has-pair' : ''}">${esc(ownLabel)}</span>
                    </button>
                  `;
                })
                .join('')
            : '<div class="muted" style="padding:16px 4px;font-size:13px;">No weapons match the selected Owned / Rarity filter.</div>'
        }
      </div>
      ${
        baselineWeapon
          ? `<div class="p-weprank-assumptions mono">Relative index anchored to <strong>${esc(baselineWeapon.name)} (100% F2P Baseline)</strong> · ${esc(activeModeLabel)}${activeSetKey ? ` · ${esc(activeSetKey)}` : ''} · ${esc(sandboxCtx?.deploymentMode?.shortLabel || 'Abyss')}</div>`
          : ''
      }
    `;

    bodyEl.querySelectorAll('[data-wr-own]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ownershipFilter = btn.dataset.wrOwn;
        renderRankingList();
      });
    });
    bodyEl.querySelectorAll('[data-wr-rar]').forEach((btn) => {
      btn.addEventListener('click', () => {
        rarityFilter = btn.dataset.wrRar;
        renderRankingList();
      });
    });
    bodyEl.querySelectorAll('[data-wr-inspect]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const wObj = ranked.find((x) => x.key === btn.dataset.wrInspect);
        if (!wObj) return;
        const topCopy = wObj.ownedCopies?.[0] || null;
        openWeaponInspector(
          topCopy
            ? { ...topCopy, owned: true }
            : { key: wObj.key, owned: false, level: 90, refinement: 1 },
          btn,
          () => openCharacterWeaponRankingModal({ char, staticProfile, sandboxCtx, kitData, account, recSets }, triggerEl)
        );
      });
    });
  };

  renderRankingList();
}

const FISHING_WEAPON_KEYS = new Set(['TheCatch', 'FleuveCendreFerryman', 'EndOfTheLine']);

function formatAcquisitionLabel(acq, key, rarity) {
  if (FISHING_WEAPON_KEYS.has(key)) return 'Fishing';
  if (acq === 'limited_5' || acq === 'limited_4') return 'Event Wish';
  if (acq === 'gacha_4') return 'Standard';
  if (acq === 'bp') return 'Battle Pass';
  if (acq === 'event_limited') return 'Event';
  if (acq === 'starglitter') return 'Starglitter';
  if (acq === 'platform_exclusive') return 'Platform Exclusive';
  if (acq === 'f2p_craft_fish') return Number(rarity) === 3 ? 'Standard' : 'Craftable';
  return '';
}

function renderRefinementPips(refinement = 1) {
  const r = Math.max(1, Math.min(5, Number(refinement) || 1));
  return `<span class="p-ref-pips" aria-label="Refinement ${r} of 5" title="Refinement R${r}">${[1, 2, 3, 4, 5]
    .map((i) => `<i class="p-ref-pip ${i <= r ? 'is-on' : ''}"></i>`)
    .join('')}</span>`;
}

const CLASS_SHORT_CODES = {
  Sword: 'SWD',
  Claymore: 'CLY',
  Polearm: 'POL',
  Bow: 'BOW',
  Catalyst: 'CAT'
};
const CLASS_ORDER = ['Sword', 'Claymore', 'Polearm', 'Bow', 'Catalyst'];
const CLASS_PLURAL = {
  Sword: 'SWORDS',
  Claymore: 'CLAYMORES',
  Polearm: 'POLEARMS',
  Bow: 'BOWS',
  Catalyst: 'CATALYSTS'
};

async function openWeaponInspector(w, triggerEl = null, onBack = null, opts = null) {
  const modal = document.getElementById('proto-weapon-modal');
  const titleEl = document.getElementById('proto-weapon-title');
  const bodyEl = document.getElementById('proto-weapon-body');
  if (!modal || !bodyEl) return;

  const isDrawer = Boolean(opts?.drawer);
  modal.classList.toggle('is-file-drawer', isDrawer);
  modal._onCloseHook = typeof opts?.onClose === 'function' ? opts.onClose : null;
  if (modal._drawerKeyHandler) {
    document.removeEventListener('keydown', modal._drawerKeyHandler);
    modal._drawerKeyHandler = null;
  }

  const drawerList = isDrawer && Array.isArray(opts?.list) ? opts.list : null;
  const drawerIdx = drawerList ? Math.max(0, Math.min(drawerList.length - 1, Number(opts?.index) || 0)) : -1;

  const meta = getWeaponMeta(w.key);
  const wepIdx = getWeaponsIndex();
  const normKey = normalizeAssetKey(w.key);
  const idxList = Array.isArray(wepIdx) ? wepIdx : Array.isArray(wepIdx?.weapons) ? wepIdx.weapons : [];
  const idxEntry =
    idxList.find((x) => x.key === w.key || normalizeAssetKey(x.key) === normKey) ||
    (!Array.isArray(wepIdx) ? wepIdx?.[w.key] : null) ||
    null;
  if (titleEl) titleEl.textContent = meta.name || w.key;
  modal.querySelector('.p-modal')?.classList.remove('is-compact');
  const isOwned = w.owned !== false;
  const ownedRef = Math.max(1, Math.min(5, Number(w.refinement) || 1));
  let activeRef = ownedRef;

  const stepDrawerFile = (delta, focusSelector = '') => {
    if (!drawerList || drawerList.length <= 1) return;
    const nextIdx = (drawerIdx + delta + drawerList.length) % drawerList.length;
    opts?.onSelectIndex?.(nextIdx);
    openWeaponInspector(drawerList[nextIdx], triggerEl, null, {
      ...opts,
      index: nextIdx,
      focusSelector
    });
  };

  if (isDrawer && drawerList && drawerList.length > 1) {
    modal._drawerKeyHandler = (e) => {
      if (modal.hidden) return;
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        stepDrawerFile(-1, '#p-drawer-prev');
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        stepDrawerFile(1, '#p-drawer-next');
      }
    };
    document.addEventListener('keydown', modal._drawerKeyHandler);
  }

  const renderWeaponModalBody = (stats, loading = false, restoreFocusSel = '') => {
    if (loading) {
      bodyEl.innerHTML = '<div class="muted">Loading weapon provenance &amp; stats...</div>';
      return;
    }
    const lv80 = stats?.lv80 || null;
    const lv90 = stats?.lv90 || null;
    const ownedLv = Number(w.level || 0);
    const showUpgradeSplit = isOwned && ownedLv > 0 && ownedLv < 90;
    const upgrades = stats?.passiveUpgrades || [];
    const passiveText = upgrades[activeRef - 1] || stats?.passiveDesc || '';
    const hasReactionBuff = /(?:Vaporize|Melt|Overloaded|Burgeon|Burning|Electro-Charged|Superconduct|Aggravate|Quicken|Hyperbloom|Bloom|Spread|Swirl|Crystallize|Frozen|Shatter|Lunar-|Stellar|Hexerei|Witch's\s*Homework|Moonsign|Nightsoul|Elemental\s+Reaction)/i.test(
      passiveText
    );
    const fallbackAtk = idxEntry?.baseAtk90 ? Math.round(idxEntry.baseAtk90) : null;
    const fallbackSub = idxEntry?.substatKey
      ? formatWeaponSubstat(idxEntry.substatKey, idxEntry.substatVal90)
      : idxEntry?.subStat
        ? formatWeaponSubstat(idxEntry.subStat, idxEntry.subVal90)
        : '';
    const lv90Line = lv90?.atk
      ? `${lv90.atk} ATK · ${formatWeaponSubstat(lv90.subKey, lv90.subVal)}`
      : fallbackAtk
        ? `${fallbackAtk} ATK${fallbackSub ? ` · ${fallbackSub}` : ''}`
        : '';
    const lv80Line = lv80?.atk ? `${lv80.atk} ATK · ${formatWeaponSubstat(lv80.subKey, lv80.subVal)}` : '';
    const investVal = isOwned ? `Lv.${ownedLv || 1} · R${ownedRef}` : '';

    const custodyHtml = isOwned
      ? w.location
        ? `<button type="button" class="p-drawer-holder-link" data-p-drawer-char="${esc(w.location)}">Held by ${esc(getCharacterMeta(w.location).name)} →</button>`
        : '<span class="p-vault-tag is-vault mono">IN VAULT</span>'
      : '';
    const originParts = [idxEntry?.originRegion, idxEntry?.originDomain].filter(Boolean);
    const originVal = originParts.join(' · ');
    const acqVal = formatAcquisitionLabel(idxEntry?.acquisition, w.key, meta.rarity || idxEntry?.rarity);
    const classVal = `${meta.weaponType || idxEntry?.weaponType || ''} · ${meta.rarity || idxEntry?.rarity || 4}★`;
    const catalogId = idxEntry?.id || meta?.id || '';

    // Sibling owned copies in account (for duplicate weapons like Favonius/Sacrificial)
    const allOwnedPool = Array.isArray(opts?.allOwned) ? opts.allOwned : getActiveAccount()?.weapons || [];
    const siblings = isOwned
      ? allOwnedPool
          .map((ow) => ({ ow, listIdx: drawerList ? drawerList.indexOf(ow) : -1 }))
          .filter(({ ow }) => ow.key === w.key && ow !== w)
      : [];
    const MAX_VISIBLE_SIB_CHIPS = 3;
    const renderSiblingsInner = (expanded) => {
      if (!siblings.length) return '';
      const spareVaultCount = siblings.filter(({ ow }) => !ow.location).length;
      const equippedEntries = siblings
        .filter(({ ow }) => Boolean(ow.location))
        .map(({ ow, listIdx }) => ({
          isVault: false,
          count: 1,
          level: Number(ow.level) || 1,
          refinement: Number(ow.refinement) || 1,
          locName: getCharacterMeta(ow.location).name,
          listIdx
        }))
        .sort((a, b) => b.level - a.level || b.refinement - a.refinement || a.locName.localeCompare(b.locName));

      const vaultMap = new Map();
      siblings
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
            vaultMap.set(key, { isVault: true, count: 1, level, refinement, locName: 'In Vault', listIdx });
          }
        });

      const grouped = [...equippedEntries, ...vaultMap.values()];
      const canCollapse = grouped.length > MAX_VISIBLE_SIB_CHIPS;
      const visible = canCollapse && !expanded ? grouped.slice(0, MAX_VISIBLE_SIB_CHIPS) : grouped;
      const hiddenCount = grouped.length - visible.length;
      const headlineTxt = spareVaultCount > 0 ? `${spareVaultCount} spare in Vault` : 'All other copies equipped';

      const chipsHtml = visible
        .map((g) => {
          const prefix = g.count > 1 ? `${g.count}× ` : '';
          const label = `${prefix}Lv.${g.level} · R${g.refinement} · ${g.locName}`;
          const cls = `p-sibling-chip mono${g.count > 1 ? ' is-grouped' : ''}`;
          return g.listIdx >= 0
            ? `<button type="button" class="${cls}" data-p-sib-idx="${g.listIdx}">${esc(label)} →</button>`
            : `<span class="${cls}">${esc(label)}</span>`;
        })
        .join('');

      const toggleHtml = canCollapse
        ? `<button type="button" class="p-sibling-toggle mono" data-p-sib-toggle="${expanded ? '0' : '1'}">${expanded ? 'Show less' : `See all (+${hiddenCount} more)`}</button>`
        : '';

      return `
        <div class="p-siblings-headline mono${spareVaultCount > 0 ? ' has-spare' : ''}">${esc(headlineTxt)}</div>
        <div class="p-drawer-siblings">${chipsHtml}${toggleHtml}</div>
      `;
    };
    const siblingsHtml = siblings.length
      ? `<div class="p-drawer-siblings-wrap" data-p-sib-wrap>${renderSiblingsInner(false)}</div>`
      : '';

    const ledgerRows = [
      custodyHtml ? ['Custody', custodyHtml, false] : null,
      investVal ? ['Investment', esc(investVal), true] : null,
      lv90Line ? ['Lv.90 Stats', esc(lv90Line), true] : null,
      showUpgradeSplit && lv80Line ? ['Lv.80 Cap', esc(lv80Line), true] : null,
      siblingsHtml ? ['Other Copies', siblingsHtml, false] : null,
      originVal ? ['Origin', esc(originVal), false] : null,
      acqVal ? ['Acquisition', esc(acqVal), false] : null,
      classVal ? ['Class', esc(classVal), true] : null,
      catalogId ? ['Catalog №', esc(String(catalogId)), true] : null
    ].filter(Boolean);

    const customNote = w.note ? String(w.note).trim() : '';

    const drawerNavHtml =
      isDrawer && drawerList && drawerList.length > 1
        ? `<div class="p-drawer-nav mono">
             <span class="p-drawer-file-id" aria-live="polite">FILE ${String(drawerIdx + 1).padStart(2, '0')} / ${String(drawerList.length).padStart(2, '0')} · ← / →</span>
             <div class="p-filter-pills" role="group" aria-label="Step through Armory files">
               <button type="button" class="p-pill-btn mono" id="p-drawer-prev" title="Previous file (Left Arrow)">← PREV</button>
               <button type="button" class="p-pill-btn mono" id="p-drawer-next" title="Next file (Right Arrow)">NEXT →</button>
             </div>
           </div>`
        : '';

    const isOwnedR5 = isOwned && ownedRef >= 5;

    if (isMobileAppMode()) {
      const mobileProvRows = [
        originVal ? ['Origin', esc(originVal)] : null,
        acqVal ? ['Acquisition', esc(acqVal)] : null,
        classVal ? ['Class', esc(classVal)] : null,
        catalogId ? ['Catalog №', esc(String(catalogId))] : null
      ].filter(Boolean);

      bodyEl.innerHTML = `
        ${
          onBack
            ? `<div style="margin-bottom:10px;">
                 <button type="button" class="p-btn p-btn-ghost p-btn-sm" id="p-wep-back-rank">← Back to Weapon Rankings</button>
               </div>`
            : ''
        }
        <section class="m-wep-sheet-hero">
          <div class="m-wep-sheet-icon" data-rarity="${meta.rarity || 4}">
            ${renderAssetIcon('weapons', w.key, meta.name, 'icon-md')}
          </div>
          <div style="min-width:0;flex:1;display:flex;flex-direction:column;gap:4px;">
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
              <span class="p-wep-star-slab mono" data-rarity="${meta.rarity || 4}">${meta.rarity || 4}★</span>
              ${investVal ? `<span class="mono" style="font-size:12.5px;font-weight:700;color:var(--p-text);">${esc(investVal)}</span>` : `<span class="mono muted" style="font-size:11.5px;">ARCHIVE</span>`}
              ${isOwnedR5 ? '<span class="p-badge mono" style="color:var(--p-gold);">R5 MAX</span>' : ''}
            </div>
            ${lv90Line ? `<div class="mono" style="font-size:13px;color:var(--p-accent);font-weight:600;">${esc(lv90Line)}</div>` : ''}
            ${custodyHtml ? `<div style="margin-top:2px;">${custodyHtml}</div>` : ''}
          </div>
        </section>

        ${
          upgrades.length > 1
            ? `<div class="m-segmented" role="group" aria-label="Refinement Rank" style="margin:12px 0 10px;">
                 ${upgrades
                   .map((_, idx) => {
                     const r = idx + 1;
                     const isActive = activeRef === r;
                     return `<button type="button" class="m-seg-btn mono ${isActive ? 'active' : ''}" data-p-wref="${r}" aria-pressed="${isActive}">R${r}</button>`;
                   })
                   .join('')}
               </div>`
            : ''
        }

        ${
          stats && (stats.passiveName || passiveText)
            ? `<section class="m-card" style="margin-top:10px;">
                 <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
                   <strong class="text-gold" style="font-size:14px;">${esc(stats.passiveName || 'Weapon Passive')}</strong>
                   ${hasReactionBuff ? '<span class="p-stamp p-stamp-mint mono">REACTION</span>' : ''}
                 </div>
                 <p class="p-kit-desc" style="margin:0;font-size:13px;line-height:1.5;">${formatGenshinRichText(passiveText)}</p>
               </section>`
            : ''
        }

        ${
          siblingsHtml
            ? `<section class="m-card" style="margin-top:10px;">
                 <div class="mono muted" style="font-size:10.5px;margin-bottom:6px;">OTHER COPIES</div>
                 ${siblingsHtml}
               </section>`
            : ''
        }

        ${
          mobileProvRows.length
            ? `<section class="m-wep-prov-grid" style="margin-top:10px;">
                 ${mobileProvRows
                   .map(
                     ([lbl, val]) => `
                     <div class="m-wep-prov-cell">
                       <span class="mono muted" style="font-size:10px;text-transform:uppercase;">${lbl}</span>
                       <strong style="font-size:12.5px;color:var(--p-text);">${val}</strong>
                     </div>`
                   )
                   .join('')}
               </section>`
            : ''
        }

        ${
          stats?.description
            ? `<p class="muted" style="font-size:12px;line-height:1.48;margin:12px 2px 4px;font-style:italic;">${formatGenshinRichText(stats.description)}</p>`
            : ''
        }

        ${
          isDrawer && drawerList && drawerList.length > 1
            ? `<div class="m-wep-pager mono" style="margin-top:12px;">
                 <button type="button" class="p-btn p-btn-outline p-btn-sm mono" id="p-drawer-prev">← Prev</button>
                 <span class="muted" aria-live="polite">${drawerIdx + 1} / ${drawerList.length}</span>
                 <button type="button" class="p-btn p-btn-outline p-btn-sm mono" id="p-drawer-next">Next →</button>
               </div>`
            : ''
        }
      `;
      bodyEl.scrollTop = 0;
    } else {
    bodyEl.innerHTML = `
      ${drawerNavHtml}
      ${
        onBack
          ? `<div style="margin-bottom:10px;">
               <button type="button" class="p-btn p-btn-ghost p-btn-sm" id="p-wep-back-rank">← Back to Weapon Rankings</button>
             </div>`
          : ''
      }
      <div class="p-rom-split">
        <dl class="p-rom-ledger">
          ${ledgerRows
            .map(
              ([lbl, val, isMono]) => `
              <div class="p-rom-row">
                <dt>${lbl}</dt>
                <dd class="${isMono ? 'mono' : ''}">${val}</dd>
              </div>`
            )
            .join('')}
        </dl>

        <div class="p-rom-specimen-col">
          <div class="p-rom-specimen-bar mono" data-rarity="${meta.rarity || 4}">
            <span>${catalogId ? `FIG. ${esc(catalogId)}` : 'SPECIMEN'}</span>
            <span>${esc((meta.type || 'WEAPON').toUpperCase())}</span>
          </div>
          <div class="p-rom-specimen-plate" data-rarity="${meta.rarity || 4}" data-weapon-type="${esc(meta.type || '')}">
            <span class="p-rom-attached-stamp mono" aria-hidden="true">SPECIMEN ATTACHED</span>
            <span class="p-crop p-crop-tl" aria-hidden="true">+</span>
            <span class="p-crop p-crop-tr" aria-hidden="true">+</span>
            <span class="p-crop p-crop-bl" aria-hidden="true">+</span>
            <span class="p-crop p-crop-br" aria-hidden="true">+</span>
            <div class="p-rom-specimen-stage">
              ${renderWeaponSplash(w.key, meta.name, 'p-rom-specimen-splash', meta.type || '')}
              <span class="p-rom-contact-shadow" aria-hidden="true"></span>
            </div>
            ${FISHING_WEAPON_KEYS.has(w.key) ? '<span class="p-overprint-stamp is-fishing is-modal-stamp mono" aria-hidden="true">FISHING</span>' : isOwnedR5 ? '<span class="p-overprint-stamp is-r5 is-modal-stamp mono" aria-hidden="true">R5 MAX</span>' : ''}
            <div class="p-rom-ruler mono" aria-hidden="true">
              <span>0</span><span>10</span><span>20</span><span>30mm</span>
            </div>
          </div>
          ${
            upgrades.length > 1
              ? `<div class="p-filter-pills p-rom-ref-strip" role="group" aria-label="Refinement Rank">
                   ${upgrades
                     .map((_, idx) => {
                       const r = idx + 1;
                       const isActive = activeRef === r;
                       const isOwnedRank = isOwned && ownedRef === r;
                       return `<button type="button" class="p-pill-btn mono ${isActive ? 'active' : ''} ${isOwnedRank ? 'is-owned-rank' : ''}" data-p-wref="${r}" aria-pressed="${isActive}" title="${isOwnedRank ? 'Owned Refinement Rank' : `Preview R${r}`}">R${r}</button>`;
                     })
                     .join('')}
                 </div>`
              : ''
          }
        </div>
      </div>

      ${
        stats && (stats.passiveName || passiveText)
          ? `<section class="p-rom-passive-band">
               <div class="p-rom-band-lbl mono">PASSIVE</div>
               <div class="p-rom-band-body">
                 <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
                   <strong class="text-gold" style="font-size:14.5px;">${esc(stats.passiveName || 'Weapon Passive')}</strong>
                   ${hasReactionBuff ? '<span class="p-stamp p-stamp-mint mono">REACTION BUFF</span>' : ''}
                 </div>
                 <p class="p-kit-desc">${formatGenshinRichText(passiveText)}</p>
               </div>
             </section>`
          : !stats
            ? `<section class="p-rom-passive-band">
                 <div class="p-rom-band-lbl mono">PASSIVE</div>
                 <div class="p-rom-band-body muted" style="font-size:13px;">Live passive &amp; lore unavailable offline — showing local provenance &amp; Lv.90 stats from catalog index.</div>
               </section>`
            : ''
      }

      ${
        stats?.description
          ? `<div class="p-rom-marginalia">${formatGenshinRichText(stats.description)}</div>`
          : ''
      }
      ${
        customNote
          ? `<div class="p-rom-marginalia">${esc(customNote)}</div>`
          : ''
      }
    `;
    }

    // Interactive vitrine specimen tilt & museum-glass specular reflection
    const plateEl = bodyEl.querySelector('.p-rom-specimen-plate');
    if (plateEl && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      let rafId = 0;
      plateEl.addEventListener('pointermove', (ev) => {
        if (ev.pointerType === 'touch') return;
        const rect = plateEl.getBoundingClientRect();
        const nx = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
        const ny = ((ev.clientY - rect.top) / rect.height) * 2 - 1;
        if (rafId) cancelAnimationFrame(rafId);
        rafId = requestAnimationFrame(() => {
          plateEl.style.setProperty('--rx', `${(-ny * 6.5).toFixed(2)}deg`);
          plateEl.style.setProperty('--ry', `${(nx * 7.5).toFixed(2)}deg`);
          plateEl.style.setProperty('--sx', `${(-nx * 6).toFixed(1)}px`);
          plateEl.style.setProperty('--mx', `${(((nx + 1) / 2) * 100).toFixed(1)}%`);
          plateEl.style.setProperty('--my', `${(((ny + 1) / 2) * 100).toFixed(1)}%`);
        });
      });
      plateEl.addEventListener('pointerleave', () => {
        if (rafId) cancelAnimationFrame(rafId);
        plateEl.style.setProperty('--rx', '0deg');
        plateEl.style.setProperty('--ry', '0deg');
        plateEl.style.setProperty('--sx', '0px');
        plateEl.style.setProperty('--mx', '50%');
        plateEl.style.setProperty('--my', '42%');
      });
    }

    bodyEl.querySelectorAll('[data-p-wref]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeRef = Number(btn.dataset.pWref) || 1;
        renderWeaponModalBody(stats, false, `[data-p-wref="${activeRef}"]`);
        const nextPlate = bodyEl.querySelector('.p-rom-specimen-plate');
        if (nextPlate) {
          nextPlate.classList.add('is-ref-pulse');
          setTimeout(() => nextPlate.classList.remove('is-ref-pulse'), 220);
        }
      });
    });
    if (onBack) {
      document.getElementById('p-wep-back-rank')?.addEventListener('click', () => onBack());
    }
    document.getElementById('p-drawer-prev')?.addEventListener('click', () => stepDrawerFile(-1, '#p-drawer-prev'));
    document.getElementById('p-drawer-next')?.addEventListener('click', () => stepDrawerFile(1, '#p-drawer-next'));
    const bindSiblingHandlers = (scopeEl) => {
      scopeEl.querySelectorAll('[data-p-sib-idx]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const nextIdx = Number(btn.dataset.pSibIdx);
          if (!drawerList || Number.isNaN(nextIdx) || nextIdx < 0 || nextIdx >= drawerList.length) return;
          opts?.onSelectIndex?.(nextIdx);
          openWeaponInspector(drawerList[nextIdx], triggerEl, null, {
            ...opts,
            index: nextIdx,
            focusSelector: '#proto-close-weapon'
          });
        });
      });
      scopeEl.querySelectorAll('[data-p-sib-toggle]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const wrap = btn.closest('[data-p-sib-wrap]');
          if (!wrap) return;
          const nextExpanded = btn.dataset.pSibToggle === '1';
          wrap.innerHTML = renderSiblingsInner(nextExpanded);
          bindSiblingHandlers(wrap);
        });
      });
    };
    bindSiblingHandlers(bodyEl);
    bodyEl.querySelector('[data-p-drawer-char]')?.addEventListener('click', (e) => {
      const charKey = e.currentTarget.dataset.pDrawerChar;
      modal._closeModal?.();
      state.inspectedCharKey = charKey;
      setActiveTab('roster');
    });

    const targetFocusSel = restoreFocusSel || opts?.focusSelector || '';
    if (targetFocusSel && !modal.hidden) {
      const targetEl = modal.querySelector(targetFocusSel);
      targetEl?.focus?.();
    }
  };

  let stats = getWeaponStats(w.key);
  if (!stats) {
    renderWeaponModalBody(null, true);
    modal._openModal ? modal._openModal(triggerEl) : (modal.hidden = false);
    await ensureWeaponStats(w.key);
    stats = getWeaponStats(w.key);
  }

  renderWeaponModalBody(stats, false);
  if (modal.hidden) {
    modal._openModal ? modal._openModal(triggerEl) : (modal.hidden = false);
  }
}

function renderArmoryView(container, account) {
  const ownedWeapons = (account.weapons || []).map((w) => ({ ...w, owned: true }));
  const ownedKeys = new Set(ownedWeapons.map((w) => w.key));
  const unownedWeapons = getAllWeaponKeys()
    .filter((k) => !ownedKeys.has(k))
    .map((k) => ({ key: k, owned: false, level: 0, refinement: 1, location: '' }));
  const allWeapons = [...ownedWeapons, ...unownedWeapons];
  const ownershipTabs = [
    { id: 'all', label: 'All' },
    { id: 'owned', label: 'Owned' },
    { id: 'unowned', label: 'Unowned' }
  ];
  const custodyTabs = [
    { id: 'all', label: 'All' },
    { id: 'issued', label: 'Issued' },
    { id: 'vault', label: 'In Vault' }
  ];
  const rarityTabs = ['All', '5★', '4★'];
  const classTabs = ['All', 'Sword', 'Claymore', 'Polearm', 'Bow', 'Catalyst'];
  if (!state.armoryRarity) state.armoryRarity = 'All';
  if (!state.armoryCustody) state.armoryCustody = 'all';
  if (!classTabs.includes(state.armoryFilter)) state.armoryFilter = 'All';
  if (state.armoryView !== 'ledger' && state.armoryView !== 'sheet') state.armoryView = 'sheet';

  container.innerHTML = `
    <div class="p-toolbar p-armory-toolbar">
      <div class="p-armory-filter-bar">
        <div class="p-filter-cluster">
          <span class="p-filter-lbl mono">OWNERSHIP</span>
          <div class="p-filter-pills" role="group" aria-label="Weapon ownership filter">
            ${ownershipTabs
              .map(
                (o) =>
                  `<button type="button" class="p-pill-btn ${state.armoryOwnership === o.id ? 'active' : ''}" data-p-aown="${o.id}" aria-pressed="${state.armoryOwnership === o.id}">${o.label}</button>`
              )
              .join('')}
          </div>
        </div>
        <div class="p-filter-cluster">
          <span class="p-filter-lbl mono">CUSTODY</span>
          <div class="p-filter-pills" role="group" aria-label="Weapon custody filter">
            ${custodyTabs
              .map(
                (c) =>
                  `<button type="button" class="p-pill-btn ${state.armoryCustody === c.id ? 'active' : ''}" data-p-acust="${c.id}" aria-pressed="${state.armoryCustody === c.id}">${c.label}</button>`
              )
              .join('')}
          </div>
        </div>
        <div class="p-filter-cluster">
          <span class="p-filter-lbl mono">RARITY</span>
          <div class="p-filter-pills" role="group" aria-label="Weapon rarity filter">
            ${rarityTabs
              .map(
                (r) =>
                  `<button type="button" class="p-pill-btn ${state.armoryRarity === r ? 'active' : ''}" data-p-arar="${r}" aria-pressed="${state.armoryRarity === r}">${r}</button>`
              )
              .join('')}
          </div>
        </div>
        <div class="p-filter-cluster">
          <span class="p-filter-lbl mono">CLASS</span>
          <div class="p-filter-pills" role="group" aria-label="Weapon class filter">
            ${classTabs
              .map(
                (f) =>
                  `<button type="button" class="p-pill-btn ${state.armoryFilter === f ? 'active' : ''}" data-p-afilt="${f}" aria-pressed="${state.armoryFilter === f}">${f}</button>`
              )
              .join('')}
          </div>
        </div>
      </div>
      <div class="p-armory-toolbar-right">
        <span id="p-armory-count" class="p-armory-count mono" aria-live="polite"></span>
        <div class="p-filter-pills" role="group" aria-label="Armory display mode">
          <button type="button" class="p-pill-btn mono ${state.armoryView === 'sheet' ? 'active' : ''}" data-p-aview="sheet" aria-pressed="${state.armoryView === 'sheet'}" title="Grouped Specimen Sheet">SHEET</button>
          <button type="button" class="p-pill-btn mono ${state.armoryView === 'ledger' ? 'active' : ''}" data-p-aview="ledger" aria-pressed="${state.armoryView === 'ledger'}" title="Ruled Accession Ledger">LEDGER</button>
        </div>
        <input type="search" id="p-armory-search" class="proto-search" style="max-width:220px;" placeholder="Filter weapons or holder..." aria-label="Filter weapons or holder" value="${esc(state.armorySearch)}" />
      </div>
    </div>

    <div id="p-armory-stage" class="p-armory-stage"></div>
  `;

  const renderWeaponCards = () => {
    const stage = document.getElementById('p-armory-stage');
    if (!stage) return;
    const q = state.armorySearch.trim().toLowerCase();
    const filtered = allWeapons
      .filter((w) => {
        if (state.armoryOwnership === 'owned') return w.owned;
        if (state.armoryOwnership === 'unowned') return !w.owned;
        return true;
      })
      .filter((w) => {
        if (state.armoryCustody === 'issued') return w.owned && Boolean(w.location);
        if (state.armoryCustody === 'vault') return w.owned && !w.location;
        return true;
      })
      .filter((w) => {
        const meta = getWeaponMeta(w.key);
        if (state.armoryRarity === '5★' && Number(meta.rarity) !== 5) return false;
        if (state.armoryRarity === '4★' && Number(meta.rarity) !== 4) return false;
        if (state.armoryFilter !== 'All' && meta.weaponType !== state.armoryFilter) return false;
        if (q) {
          const holder = w.location ? getCharacterMeta(w.location).name.toLowerCase() : '';
          return meta.name.toLowerCase().includes(q) || holder.includes(q);
        }
        return true;
      })
      .sort((a, b) => Number(b.owned) - Number(a.owned) || (b.level || 0) - (a.level || 0) || (getWeaponMeta(b.key).rarity || 0) - (getWeaponMeta(a.key).rarity || 0) || getWeaponMeta(a.key).name.localeCompare(getWeaponMeta(b.key).name));

    const countEl = document.getElementById('p-armory-count');
    if (countEl) {
      countEl.textContent = `${filtered.length} ${filtered.length === 1 ? 'RECORD' : 'RECORDS'}`;
    }

    if (!filtered.length) {
      stage.innerHTML = `
        <div class="p-panel p-armory-empty">
          <span class="muted">No weapons match your current filter combination.</span>
          <button type="button" id="p-armory-reset" class="p-btn p-btn-ghost p-btn-sm mono">Reset Filters</button>
        </div>`;
      document.getElementById('p-armory-reset')?.addEventListener('click', () => {
        state.armoryOwnership = 'owned';
        state.armoryCustody = 'all';
        state.armoryRarity = 'All';
        state.armoryFilter = 'All';
        state.armorySearch = '';
        renderArmoryView(container, account);
      });
      return;
    }

    const wepIdxRaw = getWeaponsIndex();
    const wepIdxList = Array.isArray(wepIdxRaw) ? wepIdxRaw : Array.isArray(wepIdxRaw?.weapons) ? wepIdxRaw.weapons : [];
    const wepIdxMap = new Map(wepIdxList.map((entry) => [normalizeAssetKey(entry.key), entry]));

    const copyTotalMap = new Map();
    for (const ow of ownedWeapons) {
      copyTotalMap.set(ow.key, (copyTotalMap.get(ow.key) || 0) + 1);
    }

    // Build visual display order FIRST so № serials and Drawer Prev/Next match visible layout
    let sheetGroups = null;
    let displayWeapons = filtered;
    if (state.armoryView === 'sheet') {
      sheetGroups = [];
      if (state.armoryFilter === 'All') {
        CLASS_ORDER.forEach((cls) => {
          const items = filtered.filter((w) => getWeaponMeta(w.key).weaponType === cls);
          if (items.length) sheetGroups.push({ title: CLASS_PLURAL[cls] || cls.toUpperCase(), weapons: items });
        });
        const leftovers = filtered.filter((w) => !CLASS_ORDER.includes(getWeaponMeta(w.key).weaponType));
        if (leftovers.length) sheetGroups.push({ title: 'OTHER WEAPONS', weapons: leftovers });
      } else {
        [5, 4, 3].forEach((rar) => {
          const items = filtered.filter((w) => Number(getWeaponMeta(w.key).rarity || 4) === rar);
          if (items.length) sheetGroups.push({ title: `${rar}★ RARITY`, weapons: items });
        });
      }
      displayWeapons = sheetGroups.flatMap((g) => g.weapons);
    }

    const copyOrdMap = new Map();
    const enriched = displayWeapons.map((w, idx) => {
      const meta = getWeaponMeta(w.key);
      const holderMeta = w.owned && w.location ? getCharacterMeta(w.location) : null;
      const wStats = wepIdxMap.get(normalizeAssetKey(w.key)) || null;
      const baseAtk = wStats?.baseAtk90 ? Math.round(wStats.baseAtk90) : null;
      const subText = wStats?.substatKey
        ? formatWeaponSubstat(wStats.substatKey, wStats.substatVal90)
        : wStats?.subStat
          ? formatWeaponSubstat(wStats.subStat, wStats.subVal90)
          : '';
      const serial = String(idx + 1).padStart(2, '0');
      const isFishing = FISHING_WEAPON_KEYS.has(w.key);
      const isR5 = w.owned && Number(w.refinement) >= 5;
      const copyTotal = w.owned ? copyTotalMap.get(w.key) || 1 : 0;
      const copyOrd = w.owned ? (copyOrdMap.get(w.key) || 0) + 1 : 0;
      if (w.owned) copyOrdMap.set(w.key, copyOrd);
      return {
        w,
        meta,
        holderMeta,
        wStats,
        baseAtk,
        subText,
        serial,
        isFishing,
        isR5,
        copyOrd,
        copyTotal,
        flatIdx: idx
      };
    });

    const renderSlipCard = (item) => {
      const { w, meta, holderMeta, wStats, baseAtk, subText, serial, isFishing, isR5, copyOrd, copyTotal, flatIdx } = item;
      const shortCode = CLASS_SHORT_CODES[meta.weaponType] || 'WEP';
      const regionShort = (wStats?.originRegion || '').toUpperCase();
      const rarity = Number(meta.rarity) || 4;
      return `
        <article class="p-weapon-card p-wep-specimen p-wep-slip ${w.owned ? '' : 'is-unowned'}" data-rarity="${rarity}" data-p-card-idx="${flatIdx}">
          ${
            isFishing
              ? '<span class="p-overprint-stamp is-fishing mono" aria-hidden="true">FISHING</span>'
              : isR5
                ? '<span class="p-overprint-stamp is-r5 mono" aria-hidden="true">R5 MAX</span>'
                : ''
          }
          <div class="p-wep-spec-top mono">
            <div class="p-wep-spec-head-left">
              <span class="p-wep-serial-tag">№ ${serial}</span>
              <span class="p-wep-class-tag">${shortCode}${regionShort ? ` · ${esc(regionShort)}` : ''}</span>
            </div>
            <div class="p-wep-spec-head-right">
              ${copyTotal > 1 ? `<span class="p-dup-pill mono">COPY ${copyOrd}/${copyTotal}</span>` : ''}
              <span class="p-wep-star-slab" data-rarity="${rarity}">${rarity}★</span>
            </div>
          </div>
          <div class="p-weapon-head p-wep-spec-body">
            <div class="p-wep-spec-icon">${renderAssetIcon('weapons', w.key, meta.name, 'icon-md')}</div>
            <div style="min-width:0;flex:1;">
              <button type="button" class="p-wep-open-btn p-wep-spec-name" data-p-winspect="${flatIdx}" aria-label="Inspect ${esc(meta.name)}">${esc(meta.name)}</button>
              ${
                baseAtk || subText
                  ? `<div class="p-wep-spec-stats mono">${baseAtk ? `ATK ${baseAtk}` : ''}${baseAtk && subText ? ' · ' : ''}${esc(subText)}</div>`
                  : `<div class="p-wep-spec-stats mono muted">${esc(meta.weaponType)}</div>`
              }
              ${
                w.owned
                  ? `<div class="p-wep-ref-row mono">
                       <span>LV.${w.level || 1}</span>
                       ${renderRefinementPips(w.refinement || 1)}
                     </div>`
                  : ''
              }
            </div>
          </div>
          <div class="p-weapon-foot p-wep-spec-foot">
            ${
              holderMeta
                ? `<span class="p-foot-lbl mono">ISSUED TO</span>
                   <button type="button" class="p-holder-chip" data-p-jump-char="${esc(w.location)}" aria-label="Inspect ${esc(holderMeta.name)} in Characters">
                     ${renderAssetIcon('characters', w.location, holderMeta.name, 'icon-xs')}
                     <span>${esc(holderMeta.name)}</span>
                   </button>`
                : `<span class="p-vault-tag ${w.owned ? 'is-vault' : 'is-archive'} mono">${w.owned ? 'IN VAULT' : 'ARCHIVE'}</span>
                   <span class="p-foot-origin mono">${esc(wStats?.originRegion || '')}</span>`
            }
          </div>
        </article>`;
    };

    if (state.armoryView === 'ledger') {
      stage.innerHTML = `
        <div class="p-armory-ledger-wrap">
          <table class="p-armory-ledger">
            <thead>
              <tr>
                <th scope="col">№</th>
                <th scope="col">SPECIMEN</th>
                <th scope="col">CLASS</th>
                <th scope="col">LV.90 STATS</th>
                <th scope="col">INVESTMENT</th>
                <th scope="col">CUSTODY</th>
              </tr>
            </thead>
            <tbody>
              ${enriched
                .map((item) => {
                  const { w, meta, holderMeta, wStats, baseAtk, subText, serial, isFishing, isR5, copyOrd, copyTotal, flatIdx } = item;
                  const rarity = Number(meta.rarity) || 4;
                  const shortCode = CLASS_SHORT_CODES[meta.weaponType] || 'WEP';
                  return `
                    <tr class="p-ledger-row ${w.owned ? '' : 'is-unowned'}" data-rarity="${rarity}" data-p-card-idx="${flatIdx}">
                      <td class="mono p-ledger-serial">№ ${serial}</td>
                      <td>
                        <div class="p-ledger-spec-cell">
                          ${renderAssetIcon('weapons', w.key, meta.name, 'icon-xs')}
                          <button type="button" class="p-ledger-open-btn p-ledger-name" data-p-winspect="${flatIdx}" aria-label="Inspect ${esc(meta.name)}">${esc(meta.name)}</button>
                          ${isFishing ? '<span class="p-fish-stamp-sm mono">FISHING</span>' : isR5 ? '<span class="p-ledger-r5-tag mono">R5 MAX</span>' : ''}
                          ${copyTotal > 1 ? `<span class="p-dup-pill mono">${copyOrd}/${copyTotal}</span>` : ''}
                        </div>
                      </td>
                      <td class="mono">
                        <span class="p-class-code">${shortCode}</span>
                        <span class="p-wep-star-slab" data-rarity="${rarity}">${rarity}★</span>
                      </td>
                      <td class="mono p-ledger-stats">${baseAtk ? `ATK ${baseAtk}` : '—'}${subText ? ` · ${esc(subText)}` : ''}</td>
                      <td class="mono">
                        ${w.owned ? `<span class="p-ledger-inv"><span>LV.${w.level || 1}</span>${renderRefinementPips(w.refinement || 1)}</span>` : '<span class="muted">—</span>'}
                      </td>
                      <td>
                        <div class="p-ledger-custody">
                          ${
                            holderMeta
                              ? `<button type="button" class="p-holder-chip" data-p-jump-char="${esc(w.location)}" aria-label="Inspect ${esc(holderMeta.name)} in Characters">
                                   ${renderAssetIcon('characters', w.location, holderMeta.name, 'icon-xs')}
                                   <span>${esc(holderMeta.name)}</span>
                                 </button>`
                              : `<span class="p-vault-tag ${w.owned ? 'is-vault' : 'is-archive'} mono">${w.owned ? 'IN VAULT' : 'ARCHIVE'}</span>`
                          }
                          ${wStats?.originRegion ? `<span class="p-ledger-region mono">${esc(wStats.originRegion)}</span>` : ''}
                        </div>
                      </td>
                    </tr>`;
                })
                .join('')}
            </tbody>
          </table>
        </div>
      `;
    } else {
      let cursor = 0;
      stage.innerHTML = sheetGroups
        .map((grp, gIdx) => {
          const secNum = String(gIdx + 1).padStart(2, '0');
          const grpItems = enriched.slice(cursor, cursor + grp.weapons.length);
          cursor += grp.weapons.length;
          const issuedCnt = grpItems.filter((it) => Boolean(it.holderMeta)).length;
          return `
            <section class="p-armory-section">
              <header class="p-armory-sec-head">
                <h3 class="p-armory-sec-title"><span class="mono p-sec-idx">${secNum} //</span> ${esc(grp.title)}</h3>
                <span class="p-armory-sec-rule" aria-hidden="true"></span>
                <span class="p-armory-sec-meta mono">${grpItems.length} ${grpItems.length === 1 ? 'ITEM' : 'ITEMS'}${issuedCnt ? ` · ${issuedCnt} ISSUED` : ''}</span>
              </header>
              <div class="p-armory-grid">
                ${grpItems.map(renderSlipCard).join('')}
              </div>
            </section>`;
        })
        .join('');
    }

    const openAtIdx = (idx, triggerBtn) => {
      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      stage.querySelectorAll('.is-active-file').forEach((n) => n.classList.remove('is-active-file'));
      const activeCard = stage.querySelector(`[data-p-card-idx="${idx}"]`);
      activeCard?.classList.add('is-active-file');
      openWeaponInspector(displayWeapons[idx], triggerBtn, null, {
        drawer: true,
        list: displayWeapons,
        allOwned: ownedWeapons,
        index: idx,
        onSelectIndex: (nextIdx) => {
          stage.querySelectorAll('.is-active-file').forEach((n) => n.classList.remove('is-active-file'));
          const nextCard = stage.querySelector(`[data-p-card-idx="${nextIdx}"]`);
          const nextBtn = stage.querySelector(`[data-p-winspect="${nextIdx}"]`);
          if (nextCard) {
            nextCard.classList.add('is-active-file');
            nextCard.scrollIntoView({ block: 'nearest', behavior: reducedMotion ? 'auto' : 'smooth' });
          }
          const modalEl = document.getElementById('proto-weapon-modal');
          if (nextBtn) modalEl?._setLastTrigger?.(nextBtn);
        },
        onClose: () => {
          stage.querySelectorAll('.is-active-file').forEach((n) => n.classList.remove('is-active-file'));
        }
      });
    };

    stage.querySelectorAll('[data-p-winspect]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        openAtIdx(Number(btn.dataset.pWinspect), btn);
      });
    });
    // Allow mouse click anywhere on a Ledger row (outside holder jump button) to open file
    stage.querySelectorAll('.p-ledger-row[data-p-card-idx]').forEach((row) => {
      row.addEventListener('click', (e) => {
        if (e.target.closest('[data-p-jump-char], [data-p-winspect]')) return;
        const idx = Number(row.dataset.pCardIdx);
        const btn = row.querySelector('[data-p-winspect]');
        openAtIdx(idx, btn || row);
      });
    });
    stage.querySelectorAll('[data-p-jump-char]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        state.inspectedCharKey = btn.dataset.pJumpChar;
        setActiveTab('roster');
      });
    });
    if (state.armoryView === 'sheet') {
      attachCardTilt(stage);
    }
  };

  renderWeaponCards();

  container.querySelectorAll('[data-p-acust]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.armoryCustody = btn.dataset.pAcust;
      container.querySelectorAll('[data-p-acust]').forEach((b) => {
        const active = b.dataset.pAcust === state.armoryCustody;
        b.classList.toggle('active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      renderWeaponCards();
    });
  });

  container.querySelectorAll('[data-p-aview]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.armoryView = btn.dataset.pAview;
      try {
        localStorage.setItem('aaru_armory_view', state.armoryView);
      } catch {
        // ignore storage restrictions
      }
      container.querySelectorAll('[data-p-aview]').forEach((b) => {
        const active = b.dataset.pAview === state.armoryView;
        b.classList.toggle('active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      renderWeaponCards();
    });
  });

  container.querySelectorAll('[data-p-aown]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.armoryOwnership = btn.dataset.pAown;
      container.querySelectorAll('[data-p-aown]').forEach((b) => {
        const active = b.dataset.pAown === state.armoryOwnership;
        b.classList.toggle('active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      renderWeaponCards();
    });
  });

  container.querySelectorAll('[data-p-arar]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.armoryRarity = btn.dataset.pArar;
      container.querySelectorAll('[data-p-arar]').forEach((b) => {
        const active = b.dataset.pArar === state.armoryRarity;
        b.classList.toggle('active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      renderWeaponCards();
    });
  });

  container.querySelectorAll('[data-p-afilt]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.armoryFilter = btn.dataset.pAfilt;
      container.querySelectorAll('[data-p-afilt]').forEach((b) => {
        const active = b.dataset.pAfilt === state.armoryFilter;
        b.classList.toggle('active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      renderWeaponCards();
    });
  });
  const debouncedArmoryRender = debounce(renderWeaponCards, 110);
  document.getElementById('p-armory-search')?.addEventListener('input', (e) => {
    state.armorySearch = e.target.value;
    debouncedArmoryRender();
  });
}

/* ---------- View 5: Teams Lab (Squad Formations + Resonance + Conflicts + Editor) ---------- */
const RESONANCE_NAMES = {
  Pyro: 'Fervent Flames',
  Hydro: 'Soothing Water',
  Electro: 'High Voltage',
  Cryo: 'Shattering Ice',
  Anemo: 'Impetuous Winds',
  Geo: 'Enduring Rock',
  Dendro: 'Sprawling Greenery'
};

const TEAM_BUFF_SET_LABELS = {
  ViridescentVenerer: { label: '4pc VV Shred', shred: true, nonStack: false },
  NoblesseOblige: { label: '4pc Noblesse +20% ATK', shred: false, nonStack: true },
  ScrollOfTheHeroOfCinderCity: { label: '4pc Scroll +40% DMG', shred: false, nonStack: true },
  TenacityOfTheMillelith: { label: '4pc Tenacity +20% ATK', shred: false, nonStack: true },
  DeepwoodMemories: { label: '4pc Deepwood Shred', shred: true, nonStack: true },
  SongOfDaysPast: { label: '4pc Song of Days Past', shred: false, nonStack: true },
  Instructor: { label: '4pc Instructor +120 EM', shred: false, nonStack: true },
  ArchaicPetra: { label: '4pc Archaic Petra', shred: false, nonStack: true },
  SilkenMoonsSerenade: { label: '4pc Silken Moon', shred: false, nonStack: true }
};

function auditSquadForReel(team, charMap, account, allProfiles) {
  const weapons = account.weapons || [];
  const artifacts = account.artifacts || [];
  const buffSetHolders = {};
  const buffTags = [];
  let hasShred = false;
  let builtCount = 0;

  const frames = (team.members || []).slice(0, 4).map((m, idx) => {
    const ck = m.characterKey;
    const cm = getCharacterMeta(ck);
    const owned = charMap.get(ck) || null;
    const prof = allProfiles[ck] || null;
    const eqWep = weapons.find((w) => w.location === ck) || owned?.equippedWeapon || null;
    const wKey = m.weaponKey || eqWep?.key || '';
    const wMeta = wKey ? getWeaponMeta(wKey) : null;
    const eqArts = artifacts.filter((a) => a.location === ck);
    const setCounts = {};
    eqArts.forEach((a) => {
      if (a.setKey) setCounts[a.setKey] = (setCounts[a.setKey] || 0) + 1;
    });
    const fourPcKey = Object.entries(setCounts).find(([, n]) => n >= 4)?.[0] || '';
    const twoPcKeys = Object.entries(setCounts).filter(([, n]) => n >= 2 && n < 4).map(([k]) => k);
    const setSummary = fourPcKey
      ? `4pc ${splitPascalSet(fourPcKey)}`
      : twoPcKeys.length >= 2
        ? `2pc + 2pc`
        : twoPcKeys.length === 1
          ? `2pc ${splitPascalSet(twoPcKeys[0])}`
          : 'No Set Bonus';

    if (fourPcKey && TEAM_BUFF_SET_LABELS[fourPcKey]) {
      const info = TEAM_BUFF_SET_LABELS[fourPcKey];
      if (!buffSetHolders[fourPcKey]) buffSetHolders[fourPcKey] = [];
      buffSetHolders[fourPcKey].push(cm.name);
      if (info.shred) hasShred = true;
    }
    if (prof?.features?.has_res_shred) hasShred = true;

    const lv = Number(owned?.level || 0);
    const con = Number(owned?.constellation || 0);
    const tal = owned?.talent
      ? [owned.talent.auto || 1, owned.talent.skill || 1, owned.talent.burst || 1]
      : Array.isArray(owned?.talents)
        ? owned.talents
        : [1, 1, 1];
    const isCarry = idx === 0 || /carry|dps/i.test(m.role || '');
    const isSupportLike = !isCarry && Boolean(prof?.features?.has_party_buff || prof?.features?.has_heal || prof?.features?.has_shield || /support|healer|shield|buffer/i.test(m.role || ''));
    const maxKeyTal = isCarry ? Math.max(tal[0], tal[1], tal[2]) : Math.max(tal[1], tal[2]);
    const wepLv = Number(eqWep?.level || 0);

    let status = 'ok';
    let issueTag = 'READY ✓';
    if (!owned) {
      status = 'unowned';
      issueTag = 'UNOWNED';
    } else if (lv < 80) {
      status = 'coral';
      issueTag = `LV.${lv} · UNDERLEVELED`;
    } else if (eqWep && wepLv > 0 && wepLv < 80) {
      status = 'amber';
      issueTag = `WEP LV.${wepLv}`;
    } else if (maxKeyTal < 8) {
      status = 'amber';
      issueTag = `TALENTS ${tal.join('/')}`;
    } else if (isSupportLike && !fourPcKey) {
      status = 'amber';
      issueTag = 'NO 4PC BUFF';
    } else {
      builtCount += 1;
    }

    return {
      idx,
      ck,
      cm,
      elAttr: String(cm.element || '').toLowerCase(),
      role: m.role || (idx === 0 ? 'On-Field Carry' : 'Support'),
      owned,
      lv,
      con,
      tal,
      wKey,
      wMeta,
      eqWep,
      fourPcKey,
      setSummary,
      status,
      issueTag
    };
  });

  const duplicateWarnings = [];
  for (const [setKey, holders] of Object.entries(buffSetHolders)) {
    const info = TEAM_BUFF_SET_LABELS[setKey];
    buffTags.push(info.label);
    if (info.nonStack && holders.length > 1) {
      duplicateWarnings.push(`Duplicate ${splitPascalSet(setKey)} (${holders.join(' + ')})`);
    }
  }

  const bottlenecks = frames.filter((f) => f.status === 'coral' || f.status === 'amber');
  const lead = frames[0];
  const leadRef = lead?.eqWep ? `R${lead.eqWep.refinement || 1}` : '';
  const leadBadge = lead?.owned ? `C${lead.con}${leadRef}` : 'Unowned';

  const stamp =
    bottlenecks.length === 0 && frames.every((f) => f.owned)
      ? { cls: 'is-fresh', text: 'SHOWCASE READY' }
      : bottlenecks.some((b) => b.status === 'coral')
        ? { cls: 'is-overdue', text: `${bottlenecks.length} BOTTLENECK${bottlenecks.length > 1 ? 'S' : ''}` }
        : { cls: 'is-aging', text: `${bottlenecks.length} UPGRADE${bottlenecks.length > 1 ? 'S' : ''} NEEDED` };

  return { frames, builtCount, bottlenecks, buffTags, hasShred, duplicateWarnings, leadBadge, stamp };
}

function renderTeamsView(container, account) {
  const readOnly = isReadOnly();
  const teams = account.teams || [];
  const charMap = new Map((account.characters || []).map((c) => [c.key, c]));
  const prefarmSet = new Set((account.prefarmQueue || []).map((t) => t.characterKey));
  const conflicts = detectTeamWeaponConflicts(teams);
  const ownedChars = (account.characters || []).filter((c) => c.owned).sort((a, b) => getCharacterMeta(a.key).name.localeCompare(getCharacterMeta(b.key).name));
  const ownedKeysSet = new Set(ownedChars.map((c) => c.key));
  const allProfiles = getAllStaticKitProfiles();
  const profileKeys = Object.keys(allProfiles).sort((a, b) => (allProfiles[a]?.name || a).localeCompare(allProfiles[b]?.name || b));
  const enemiesAll = getEnemiesIndex();
  const notableEnemies = [
    ...enemiesAll.filter((e) => e.category === 'weekly_boss'),
    ...enemiesAll.filter((e) => e.category === 'boss').slice(0, 35)
  ];
  const selectedEnemy = notableEnemies.find((e) => String(e.id) === String(state.selectedEnemyId || '')) || null;
  const activeResMap = selectedEnemy?.res || { pyro: 0.1, hydro: 0.1, electro: 0.1, cryo: 0.1, anemo: 0.1, geo: 0.1, dendro: 0.1, physical: 0.1 };
  const RES_LABELS = [
    ['pyro', 'Pyro'],
    ['hydro', 'Hydro'],
    ['electro', 'Electro'],
    ['cryo', 'Cryo'],
    ['anemo', 'Anemo'],
    ['geo', 'Geo'],
    ['dendro', 'Dendro'],
    ['physical', 'Phys']
  ];

  if (!state.synergyAnchorKey || !allProfiles[state.synergyAnchorKey]) {
    state.synergyAnchorKey = ownedChars[0]?.key || (allProfiles.Skirk ? 'Skirk' : profileKeys[0] || '');
  }
  const activeTab = state.teamsSubTab === 'synergy' ? 'synergy' : 'reels';
  const anchorKey = state.synergyAnchorKey;
  const activeSlots = (state.synergyTeamSlots || []).filter((k) => k && k !== anchorKey);
  const gaugeTable = getGaugeTable();
  const squadTradeoffs = anchorKey
    ? analyzeTeamTradeoffs([anchorKey, ...activeSlots], allProfiles, getCharacterMeta, gaugeTable, account)
    : [];
  const synergy = anchorKey
    ? rankPartnersAndSubstitutes(anchorKey, {
        teamSoFar: activeSlots,
        ownedKeys: ownedKeysSet,
        deploymentMode: state.deploymentMode,
        scenarioMode: state.scenarioMode,
        allProfiles,
        charMetaFn: getCharacterMeta
      })
    : null;

  const saveTeams = async (nextTeams) => {
    account.teams = nextTeams;
    renderTeamsView(container, account);
    if (state.isPreviewDemo) return;
    try {
      await saveAccountSection(state.sessionUser, 'teams', account.teams);
    } catch (err) {
      showToast(`Teams save failed: ${err.message}`);
    }
  };

  container.innerHTML = `
    <section class="p-panel p-pf-command p-pf-dispatch" style="margin-bottom:16px;">
      <div class="p-pf-topbar">
        <div class="p-pf-subtabs" role="tablist" aria-label="Teams Lab Sections">
          <button type="button" role="tab" aria-selected="${activeTab === 'reels'}" class="p-pf-subtab ${activeTab === 'reels' ? 'is-active' : ''}" data-tm-tab="reels">
            <span>Saved Reels</span>
            <span class="p-pf-count mono">${teams.length}</span>
          </button>
          <button type="button" role="tab" aria-selected="${activeTab === 'synergy'}" class="p-pf-subtab ${activeTab === 'synergy' ? 'is-active' : ''}" data-tm-tab="synergy">
            <span>Synergy Lab</span>
            <span class="p-pf-count mono">4P</span>
          </button>
        </div>
        <div class="p-pf-top-right">
          <div class="p-lens-pills" role="group" aria-label="Deployment Mode">
            ${Object.values(DEPLOYMENT_MODES)
              .map(
                (m) =>
                  `<button type="button" class="p-pill-btn ${state.deploymentMode === m.id ? 'active' : ''}" data-p-tdeploy="${m.id}" title="${esc(m.note)}">${esc(m.shortLabel)}</button>`
              )
              .join('')}
          </div>
          ${
            !readOnly && activeTab === 'reels' && ownedChars.length >= 4
              ? `<button type="button" class="p-btn p-btn-primary p-btn-sm" data-tm-toggle-add aria-expanded="${Boolean(state.teamsAddOpen)}">${
                  state.teamsAddOpen ? 'Close' : '+ Record Reel'
                }</button>`
              : ''
          }
        </div>
      </div>

      ${
        !readOnly && activeTab === 'reels' && state.teamsAddOpen && ownedChars.length >= 4
          ? `<form id="p-team-add-form" class="p-pf-add-drawer p-pf-accession" style="margin-top:12px;">
               <span class="p-pf-acc-tag mono">REEL № ${String(teams.length + 1).padStart(2, '0')} · NEW SQUAD RECORDING</span>
               <label class="proto-field" style="min-width:170px;flex:1;">
                 <span>Reel Name</span>
                 <input type="text" name="name" placeholder="e.g. Mitya Hypercarry" required class="p-input" />
               </label>
               <label class="proto-field" style="min-width:120px;">
                 <span>Archetype</span>
                 <input type="text" name="archetype" placeholder="Hypercarry" value="Hypercarry" class="p-input" />
               </label>
               ${[1, 2, 3, 4]
                 .map(
                   (slot, idx) => `
                   <label class="proto-field" style="min-width:130px;">
                     <span>0${slot}A ${slot === 1 ? 'Carry' : 'Support'}</span>
                     <select name="slot${slot}" class="proto-select">
                       ${ownedChars.map((c, ci) => `<option value="${esc(c.key)}" ${ci === idx ? 'selected' : ''}>${esc(getCharacterMeta(c.key).name)}</option>`).join('')}
                     </select>
                   </label>`
                 )
                 .join('')}
               <button type="submit" class="p-btn p-btn-primary">Stamp Reel</button>
             </form>`
          : ''
      }
    </section>

    ${
      activeTab === 'synergy'
        ? `<section class="p-panel p-syn-bench" style="margin-bottom:16px;">
             <div class="p-syn-bench-top">
               <div class="p-filter-cluster">
                 <span class="p-filter-lbl mono">SCENARIO</span>
                 <div class="p-filter-pills" role="group" aria-label="Scenario">
                   ${Object.values(SCENARIO_MODES)
                     .map(
                       (sc) =>
                         `<button type="button" class="p-pill-btn ${state.scenarioMode === sc.id ? 'active' : ''}" data-p-tscen="${sc.id}">${esc(sc.label)}</button>`
                     )
                     .join('')}
                 </div>
               </div>
               <label class="proto-field p-syn-enemy-field">
                 <span class="p-filter-lbl mono">ENEMY TARGET · RES BASELINE</span>
                 <select id="p-enemy-target" class="proto-select">
                   <option value="">Standard Target (10% All RES)</option>
                   ${notableEnemies
                     .map(
                       (e) =>
                         `<option value="${esc(String(e.id))}" ${String(state.selectedEnemyId) === String(e.id) ? 'selected' : ''}>${esc(e.name)}${e.category === 'weekly_boss' ? ' [Weekly]' : ''}</option>`
                     )
                     .join('')}
                 </select>
               </label>
             </div>
             <div class="p-syn-res-strip mono">
               <span class="muted">${selectedEnemy ? `${esc(selectedEnemy.name).toUpperCase()} RES` : 'TARGET RES'}</span>
               ${RES_LABELS.map(([rk, lbl]) => {
                 const pctVal = Math.round((Number(activeResMap[rk] ?? 0.1) || 0) * 100);
                 return `<span class="p-stamp ${pctVal >= 50 ? 'p-stamp-amber' : ''}">${lbl.toUpperCase()} ${pctVal}%</span>`;
               }).join('')}
             </div>
           </section>

           ${
             profileKeys.length
               ? `<section class="p-panel p-syn-deck">
                    <div class="p-syn-deck-head">
                      <div>
                        <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">
                          <span class="p-reel-slab mono">TEST STRIP · 4P</span>
                          <h2 class="p-reel-title">Synergy &amp; Substitutes Audition</h2>
                        </div>
                        ${synergy?.modeNote ? `<div class="p-row-sub" style="font-size:12px;margin-top:4px;">${esc(synergy.modeNote)}</div>` : ''}
                      </div>
                      ${
                        !readOnly && anchorKey && activeSlots.length >= 1
                          ? `<button type="button" class="p-btn p-btn-primary p-btn-sm" id="p-syn-save-reel">+ Save as Reel</button>`
                          : ''
                      }
                    </div>

                    <div class="p-filmstrip p-syn-filmstrip">
                      <div class="p-film-sprockets" aria-hidden="true"><span class="p-film-edge-code mono">AARU 400 · SYNERGY TEST STRIP · 35MM</span></div>
                      <div class="p-syn-cast-grid">
                        ${(() => {
                          const anchorMeta = getCharacterMeta(anchorKey);
                          const anchorEl = String(anchorMeta.element || '').toLowerCase();
                          const anchorCard = `
                            <div class="p-syn-slot-card is-anchor" data-el="${esc(anchorEl)}">
                              <div class="p-film-frame-top mono">
                                <span>01A · ANCHOR</span>
                                <span class="text-gold">${ownedKeysSet.has(anchorKey) ? 'OWNED ★' : 'THEORY'}</span>
                              </div>
                              <div class="p-syn-slot-visual">
                                ${renderAssetIcon('characters', anchorKey, anchorMeta.name, 'icon-md')}
                                <div style="min-width:0;flex:1;">
                                  <div class="p-film-char-name">${esc(anchorMeta.name)}</div>
                                  <div class="p-film-char-meta mono">${esc(anchorMeta.element)} · ${esc(anchorMeta.weaponType)}</div>
                                </div>
                              </div>
                              <div class="p-syn-slot-sel">
                                <select id="p-syn-anchor" class="proto-select" aria-label="Anchor Character">
                                  ${profileKeys
                                    .map(
                                      (k) =>
                                        `<option value="${esc(k)}" ${k === anchorKey ? 'selected' : ''}>${esc(allProfiles[k]?.name || k)}${ownedKeysSet.has(k) ? ' ★' : ''}</option>`
                                    )
                                    .join('')}
                                </select>
                              </div>
                            </div>`;

                          const mateCards = [0, 1, 2]
                            .map((idx) => {
                              const mk = state.synergyTeamSlots[idx] || '';
                              const mm = mk ? getCharacterMeta(mk) : null;
                              const mel = mm ? String(mm.element || '').toLowerCase() : '';
                              return `
                                <div class="p-syn-slot-card ${mk ? '' : 'is-open'}" ${mel ? `data-el="${esc(mel)}"` : ''}>
                                  <div class="p-film-frame-top mono">
                                    <span>0${idx + 2}A · TEAMMATE</span>
                                    <span class="${mk ? (ownedKeysSet.has(mk) ? 'text-mint' : 'muted') : 'muted'}">${mk ? (ownedKeysSet.has(mk) ? 'OWNED ★' : 'THEORY') : 'OPEN'}</span>
                                  </div>
                                  <div class="p-syn-slot-visual">
                                    ${
                                      mm
                                        ? `${renderAssetIcon('characters', mk, mm.name, 'icon-md')}
                                           <div style="min-width:0;flex:1;">
                                             <div class="p-film-char-name">${esc(mm.name)}</div>
                                             <div class="p-film-char-meta mono">${esc(mm.element)} · ${esc(mm.weaponType)}</div>
                                           </div>`
                                        : `<div class="p-syn-empty-avatar mono">+</div>
                                           <div style="min-width:0;flex:1;">
                                             <div class="p-film-char-name muted">Open Slot</div>
                                             <div class="p-film-char-meta mono">Pick below or click + Slot</div>
                                           </div>`
                                    }
                                  </div>
                                  <div class="p-syn-slot-sel">
                                    <select class="proto-select" data-p-syn-slot="${idx}" aria-label="Teammate ${idx + 1}">
                                      <option value="">— Open Slot —</option>
                                      ${profileKeys
                                        .filter((k) => k !== anchorKey)
                                        .map(
                                          (k) =>
                                            `<option value="${esc(k)}" ${mk === k ? 'selected' : ''}>${esc(allProfiles[k]?.name || k)}${ownedKeysSet.has(k) ? ' ★' : ''}</option>`
                                        )
                                        .join('')}
                                    </select>
                                  </div>
                                </div>`;
                            })
                            .join('');
                          return anchorCard + mateCards;
                        })()}
                      </div>
                      <div class="p-film-sprockets" aria-hidden="true"></div>
                    </div>

                    ${
                      synergy?.anchorConditionStatuses?.length || squadTradeoffs.length
                        ? `<div class="p-syn-diagnostics">
                             ${
                               synergy?.anchorConditionStatuses?.length
                                 ? `<div class="p-syn-cond-row">
                                      <span class="p-filter-lbl mono">KIT CONDITIONS</span>
                                      <div style="display:flex;gap:6px;flex-wrap:wrap;">
                                        ${synergy.anchorConditionStatuses
                                          .map((cs) => `<span class="p-stamp ${cs.active ? 'p-stamp-mint' : 'p-stamp-amber'} mono" title="${esc(cs.note)}">${esc(cs.label)}${cs.active ? ' ✓' : ' · INACTIVE'}</span>`)
                                          .join('')}
                                      </div>
                                    </div>`
                                 : ''
                             }
                             ${
                               squadTradeoffs.length
                                 ? `<div class="p-syn-tradeoffs">
                                      <span class="p-filter-lbl mono">SQUAD TRADEOFFS &amp; AURA STABILITY</span>
                                      <ul class="p-strategy-bullets">
                                        ${squadTradeoffs
                                          .map(
                                            (tf) =>
                                              `<li class="${tf.tone === 'ok' ? '' : 'is-warn'}"><strong class="mono">${esc(tf.title)}:</strong> ${esc(tf.detail)}</li>`
                                          )
                                          .join('')}
                                      </ul>
                                    </div>`
                                 : ''
                             }
                           </div>`
                        : ''
                    }

                    <div class="p-syn-columns">
                      <div class="p-syn-col">
                        <div class="p-syn-col-head">
                          <span class="p-dom-idx mono">01</span>
                          <strong class="text-gold">IDEAL BASELINE PARTNERS</strong>
                        </div>
                        <div class="p-syn-list">
                          ${(synergy?.idealPartners || [])
                            .map((p, pIdx) => {
                              const inSquad = activeSlots.includes(p.key);
                              return `
                              <div class="p-sub-card p-syn-card" data-el="${esc(String(p.element || '').toLowerCase())}">
                                <div class="p-syn-card-top">
                                  <div class="p-row-left" style="min-width:0;">
                                    <span class="mono muted" style="font-size:10.5px;">0${pIdx + 1}</span>
                                    ${renderAssetIcon('characters', p.key, p.name, 'icon-xs')}
                                    <strong style="font-size:13.5px;">${esc(p.name)}</strong>
                                  </div>
                                  <div style="display:flex;align-items:center;gap:6px;">
                                    <span class="p-stamp ${p.owned ? 'p-stamp-mint' : ''} mono">${p.owned ? 'OWNED' : 'UNOWNED'}</span>
                                    <button type="button" class="p-film-pf-btn" data-p-syn-pick="${esc(p.key)}" ${inSquad ? 'disabled' : ''}>${inSquad ? 'IN SLOT' : '+ Slot'}</button>
                                  </div>
                                </div>
                                <div class="p-row-sub" style="font-size:12px;">${esc(p.reasons.join(' · ') || p.element)}</div>
                                ${p.tradeoffWarning ? `<div class="text-coral" style="font-size:11.5px;">⚠ ${esc(p.tradeoffWarning)}</div>` : ''}
                              </div>`;
                            })
                            .join('')}
                        </div>
                      </div>

                      <div class="p-syn-col">
                        <div class="p-syn-col-head">
                          <span class="p-dom-idx mono">02</span>
                          <strong class="text-mint">WORK WITH WHAT YOU GOT ${synergy?.missingTargetPartner ? `· FOR ${esc(synergy.missingTargetPartner.name).toUpperCase()}` : '· OWNED FIT'}</strong>
                        </div>
                        <div class="p-syn-list">
                          ${
                            synergy?.ownedSubstitutes?.length
                              ? synergy.ownedSubstitutes
                                  .map((sub, sIdx) => {
                                    const inSquad = activeSlots.includes(sub.key);
                                    return `
                                    <div class="p-sub-card p-syn-card" data-el="${esc(String(sub.element || '').toLowerCase())}">
                                      <div class="p-syn-card-top">
                                        <div class="p-row-left" style="min-width:0;">
                                          <span class="mono muted" style="font-size:10.5px;">0${sIdx + 1}</span>
                                          ${renderAssetIcon('characters', sub.key, sub.name, 'icon-xs')}
                                          <strong style="font-size:13.5px;">${esc(sub.name)}</strong>
                                        </div>
                                        <div style="display:flex;align-items:center;gap:6px;">
                                          <span class="p-stamp mono">${esc(sub.element)}</span>
                                          <button type="button" class="p-film-pf-btn" data-p-syn-pick="${esc(sub.key)}" ${inSquad ? 'disabled' : ''}>${inSquad ? 'IN SLOT' : '+ Slot'}</button>
                                        </div>
                                      </div>
                                      <div class="p-row-sub" style="font-size:12px;">Covers: <strong>${esc(sub.covers.join(' · '))}</strong></div>
                                      ${sub.missing.length ? `<div class="muted" style="font-size:11.5px;">Missing: ${esc(sub.missing.join(' · '))}</div>` : ''}
                                      ${sub.tradeoffWarning ? `<div class="text-coral" style="font-size:11.5px;">⚠ ${esc(sub.tradeoffWarning)}</div>` : ''}
                                    </div>`;
                                  })
                                  .join('')
                              : '<div class="muted" style="font-size:12.5px;padding:10px 0;">Add characters in your owned roster to evaluate owned substitutes.</div>'
                          }
                        </div>
                      </div>
                    </div>
                  </section>`
               : ''
           }`
        : `${
            conflicts.length
              ? `<section class="p-panel" style="border-color:rgba(248,113,113,0.45);margin-bottom:14px;">
                   <div class="p-panel-head"><h2 class="p-panel-title text-coral">Weapon Sharing Conflicts (${conflicts.length})</h2></div>
                   <div class="p-list">
                     ${conflicts.map((c) => `<div class="p-row"><span>${esc(c.weaponName || c.weaponKey)}</span><span class="muted">${esc((c.teams || []).join(' · '))}</span></div>`).join('')}
                   </div>
                 </section>`
              : ''
          }
          <div class="p-list" style="gap:18px;">
            ${
              teams.length
                ? teams
                    .map((t, tIdx) => {
                      const counts = {};
                      (t.members || []).forEach((m) => {
                        const el = getCharacterMeta(m.characterKey).element;
                        if (el) counts[el] = (counts[el] || 0) + 1;
                      });
                      const resonances = Object.entries(counts)
                        .filter(([, n]) => n >= 2)
                        .map(([el]) => RESONANCE_NAMES[el] || `${el} Resonance`);
                      const squadKeys = (t.members || []).map((m) => m.characterKey).filter(Boolean);
                      const audit = auditSquadForReel(t, charMap, account, allProfiles);
                      const teamCondNotes = [];
                      const seenCondText = new Set();
                      const pushCond = (ok, text) => {
                        if (!text || seenCondText.has(text)) return;
                        seenCondText.add(text);
                        teamCondNotes.push({ ok, text });
                      };
                      squadKeys.forEach((mk) => {
                        const prof = allProfiles[mk];
                        if (!prof) return;
                        evaluateTeamConditions(mk, prof, squadKeys.filter((x) => x !== mk), 0, allProfiles, getCharacterMeta).forEach((cs) => {
                          if (!cs.active && (cs.kind === 'elementLock' || cs.kind === 'elementCount')) {
                            pushCond(false, `${prof.name}: ${cs.label} inactive`);
                          } else if (cs.active && cs.kind === 'faction') {
                            pushCond(true, cs.label);
                          }
                        });
                      });
                      if (squadKeys.includes('Furina')) {
                        squadKeys.forEach((mk) => {
                          const ch = allProfiles[mk]?.channelShares || {};
                          if ((ch.lunar_crit || 0) + (ch.stellar_crit || 0) >= 0.4) {
                            pushCond(false, `${allProfiles[mk]?.name || mk}: Furina Fanfare doesn't buff Lunar/Stellar CRIT`);
                          }
                        });
                      }
                      const sideLabel = tIdx % 2 === 0 ? 'SIDE A' : 'SIDE B';
                      const reelNum = String(tIdx + 1).padStart(2, '0');
                      return `
                        <article class="p-panel p-reel-card p-reel-overdrive">
                          <div class="p-reel-jcard-head">
                            <span class="p-reel-watermark" aria-hidden="true">${reelNum}</span>
                            <div class="p-reel-jcard-left">
                              <span class="p-reel-slab mono">REEL ${reelNum} · ${sideLabel}</span>
                              <h2 class="p-reel-title">${esc(t.name)}</h2>
                              <span class="p-stamp mono">${esc(t.archetype || 'SQUAD')}</span>
                              ${resonances.map((r) => `<span class="p-stamp p-stamp-mint mono">${esc(r)}</span>`).join('')}
                            </div>
                            <div class="p-reel-jcard-right">
                              ${renderDeterministicBarcodeSvg(t.id || t.name, 84, 18)}
                              <span class="p-ink-stamp-sm ${audit.stamp.cls} mono">${esc(audit.stamp.text)}</span>
                              <button type="button" class="p-xref-link" data-p-load-synergy="${esc(t.id)}" title="Open this squad in Synergy Lab">→ Synergy Lab</button>
                              ${!readOnly ? `<button type="button" class="p-btn p-btn-ghost p-btn-xs text-coral" data-p-team-del="${esc(t.id)}">×</button>` : ''}
                            </div>
                          </div>

                          <div class="p-filmstrip" aria-label="${esc(t.name)} 4-Frame Contact Sheet">
                            <div class="p-film-sprockets" aria-hidden="true"><span class="p-film-edge-code mono">AARU 400 · REEL ${reelNum} · ${sideLabel} · 35MM</span></div>
                            <div class="p-film-frames">
                              ${audit.frames
                                .map((f) => {
                                  const isBottleneck = f.status === 'coral' || f.status === 'amber';
                                  const inQueue = prefarmSet.has(f.ck);
                                  return `
                                    <div class="p-film-frame ${isBottleneck ? `is-bottleneck is-${f.status}` : ''}" data-el="${esc(f.elAttr)}">
                                      <div class="p-film-frame-top mono">
                                        <span>0${f.idx + 1}A · ${esc(f.idx === 0 ? 'CARRY' : 'SUPPORT')}</span>
                                        <span class="${f.owned ? 'text-gold' : 'muted'}">${f.owned ? `LV.${f.lv} · C${f.con}` : 'UNOWNED'}</span>
                                      </div>
                                      <button type="button" class="p-film-frame-body" data-p-jump-char="${esc(f.ck)}" title="Open ${esc(f.cm.name)} Sheet">
                                        ${renderAssetIcon('characters', f.ck, f.cm.name, 'icon-md')}
                                        <div style="min-width:0;flex:1;">
                                          <div class="p-film-char-name">${esc(f.cm.name)}</div>
                                          <div class="p-film-char-meta mono">${
                                            f.wMeta ? `${esc(f.wMeta.name)} (R${f.eqWep?.refinement || 1})` : 'No Weapon'
                                          }</div>
                                          <div class="p-film-char-set mono">${esc(f.setSummary)}</div>
                                        </div>
                                      </button>
                                      <div class="p-film-frame-foot mono">
                                        <span class="p-film-status is-${f.status}">${esc(f.issueTag)}</span>
                                        ${
                                          isBottleneck && f.owned && !readOnly && !inQueue
                                            ? `<button type="button" class="p-film-pf-btn" data-p-quick-pf="${esc(f.ck)}" title="Add ${esc(f.cm.name)} to Prefarm Queue">+ Prefarm</button>`
                                            : `<span class="muted">${f.owned ? `A/E/Q ${f.tal.join('/')}` : '—'}</span>`
                                        }
                                      </div>
                                    </div>`;
                                })
                                .join('')}
                            </div>
                            <div class="p-film-sprockets" aria-hidden="true"></div>
                          </div>

                          <div class="p-reel-audit-bar">
                            <div class="p-reel-audit-cell">
                              <span class="p-filter-lbl mono">TEAM INVESTMENT</span>
                              <div class="mono" style="font-size:12.5px;">
                                <strong class="${audit.builtCount === 4 ? 'text-mint' : 'text-amber'}">${audit.builtCount}/4 BUILT</strong>
                                ${
                                  audit.bottlenecks.length
                                    ? `<span class="muted"> · Fix ${esc(audit.bottlenecks.map((b) => `${b.cm.name} (${b.issueTag})`).slice(0, 2).join(', '))}</span>`
                                    : '<span class="text-mint"> · No build bottlenecks</span>'
                                }
                              </div>
                            </div>
                            <div class="p-reel-audit-cell">
                              <span class="p-filter-lbl mono">ACTIVE TEAM BUFFS &amp; SHRED</span>
                              <div style="display:flex;gap:5px;flex-wrap:wrap;margin-top:2px;">
                                ${
                                  audit.buffTags.length
                                    ? audit.buffTags.map((bt) => `<span class="p-stamp p-stamp-mint mono">${esc(bt)}</span>`).join('')
                                    : '<span class="p-stamp p-stamp-amber mono">NO 4PC TEAM BUFF SET</span>'
                                }
                                ${!audit.hasShred ? '<span class="p-stamp p-stamp-amber mono">NO RES SHRED</span>' : ''}
                                ${audit.duplicateWarnings.map((dw) => `<span class="p-stamp p-stamp-coral mono">${esc(dw)}</span>`).join('')}
                              </div>
                            </div>
                            <details class="p-reel-audit-cell p-reel-diag-details" ${window.innerWidth > 768 ? 'open' : ''}>
                              <summary class="p-filter-lbl mono p-reel-diag-summary">▾ TEAM DIAGNOSTICS</summary>
                              <div class="p-row-sub" style="font-size:12px;margin-top:4px;">
                                Your Carry: <strong class="mono text-gold">${esc(audit.leadBadge)}</strong> · ${audit.buffTags.length} buff set${audit.buffTags.length === 1 ? '' : 's'}
                                ${audit.bottlenecks.length ? ' — support levels, buff talents &amp; shred explain most 2–3× showcase gaps.' : ' — full team foundation is ready for endgame clears.'}
                              </div>
                            </details>
                          </div>

                          ${
                            teamCondNotes.length
                              ? `<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:10px 16px;border-bottom:1px solid var(--p-border);background:rgba(6,8,18,0.28);">
                                   <span class="p-filter-lbl mono">FACTION &amp; KIT</span>
                                   ${teamCondNotes.slice(0, 4).map((n) => `<span class="p-stamp mono ${n.ok ? 'p-stamp-mint' : 'p-stamp-amber'}">${esc(n.text)}</span>`).join('')}
                                 </div>`
                              : ''
                          }

                          ${
                            t.testLab?.rotationFeel || !readOnly
                              ? `<div class="p-reel-rot-wrap">
                                   ${
                                     !readOnly && audit.frames.length
                                       ? `<div class="p-rot-chips" aria-label="Quick rotation step chips">
                                            ${audit.frames
                                              .map((f) => `<button type="button" class="p-rot-chip mono" data-p-rot-add="${esc(f.cm.name)} ${f.role === 'CARRY' ? 'E' : 'EQ'}" data-p-rot-team="${esc(t.id)}">+ ${esc(f.cm.name)} ${f.role === 'CARRY' ? 'E' : 'EQ'}</button>`)
                                              .join('')}
                                          </div>`
                                       : ''
                                   }
                                   <div class="p-reel-rot-row">
                                     <span class="p-filter-lbl mono">ROTATION</span>
                                     <input type="text" class="p-input p-reel-rot-input" placeholder="e.g. Support EQ → Shred E → Buffer EQ → Carry Combo..." value="${esc(t.testLab?.rotationFeel || '')}" data-p-team-note="${esc(t.id)}" ${readOnly ? 'disabled' : ''} />
                                   </div>
                                 </div>`
                              : ''
                          }
                        </article>`;
                    })
                    .join('')
                : `<div class="p-panel muted">No rotation reels recorded yet — click <strong>+ Record Reel</strong> above to audit your 4-character squad.</div>`
            }
          </div>`
    }
  `;

  container.querySelectorAll('[data-p-rot-add]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (readOnly) return;
      const step = btn.dataset.pRotAdd;
      const teamId = btn.dataset.pRotTeam;
      const input = container.querySelector(`[data-p-team-note="${CSS.escape(teamId)}"]`);
      if (!input || !step) return;
      const prev = input.value.trim();
      input.value = prev ? `${prev} → ${step}` : step;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
  });

  container.querySelectorAll('[data-tm-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.teamsSubTab = btn.dataset.tmTab;
      renderTeamsView(container, account);
    });
  });

  container.querySelector('[data-tm-toggle-add]')?.addEventListener('click', () => {
    state.teamsAddOpen = !state.teamsAddOpen;
    renderTeamsView(container, account);
  });

  container.querySelectorAll('[data-p-load-synergy]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const t = teams.find((x) => x.id === btn.dataset.pLoadSynergy);
      if (!t || !t.members?.length) return;
      state.synergyAnchorKey = t.members[0].characterKey;
      state.synergyTeamSlots = [
        t.members[1]?.characterKey || '',
        t.members[2]?.characterKey || '',
        t.members[3]?.characterKey || ''
      ];
      state.teamsSubTab = 'synergy';
      renderTeamsView(container, account);
    });
  });

  container.querySelectorAll('[data-p-quick-pf]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (readOnly) return;
      const ck = btn.dataset.pQuickPf;
      if (!ck || prefarmSet.has(ck)) return;
      const nextQueue = [
        ...(account.prefarmQueue || []),
        {
          id: `pf_${Date.now()}_${ck}`,
          characterKey: ck,
          tier: (account.prefarmQueue || []).length + 1,
          targetLevel: 80,
          targetTalent: { auto: 1, skill: 8, burst: 8 }
        }
      ];
      account.prefarmQueue = nextQueue;
      renderTeamsView(container, account);
      showToast(`Added ${getCharacterMeta(ck).name} to Prefarm Queue`);
      if (!state.isPreviewDemo) {
        try {
          await saveAccountSection(state.sessionUser, 'prefarmQueue', account.prefarmQueue);
        } catch (err) {
          showToast(`Prefarm save failed: ${err.message}`);
        }
      }
    });
  });

  document.getElementById('p-team-add-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (readOnly) return;
    const fd = new FormData(e.target);
    const members = [1, 2, 3, 4].map((slot) => {
      const ck = fd.get(`slot${slot}`);
      const owned = charMap.get(ck);
      return {
        characterKey: ck,
        role: slot === 1 ? 'On-Field Carry' : 'Support',
        weaponKey: owned?.equippedWeapon?.key || ''
      };
    });
    const nextTeam = {
      id: `team_${Date.now()}`,
      name: String(fd.get('name') || 'New Squad').trim(),
      archetype: String(fd.get('archetype') || 'Squad').trim(),
      members,
      testLab: { rotationFeel: '' }
    };
    await saveTeams([...teams, nextTeam]);
    showToast(`Created ${nextTeam.name}`);
  });

  container.querySelectorAll('[data-p-team-del]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await saveTeams(teams.filter((t) => t.id !== btn.dataset.pTeamDel));
      showToast('Deleted squad');
    });
  });

  container.querySelectorAll('[data-p-team-note]').forEach((input) => {
    input.addEventListener('change', async () => {
      const t = teams.find((x) => x.id === input.dataset.pTeamNote);
      if (!t) return;
      t.testLab = { ...(t.testLab || {}), rotationFeel: input.value };
      await saveTeams(teams);
      showToast('Saved rotation note');
    });
  });

  container.querySelectorAll('[data-p-jump-char]').forEach((slot) => {
    slot.addEventListener('click', () => {
      state.inspectedCharKey = slot.dataset.pJumpChar;
      setActiveTab('roster');
    });
  });

  container.querySelectorAll('[data-p-tdeploy]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.deploymentMode = btn.dataset.pTdeploy;
      renderTeamsView(container, account);
    });
  });

  container.querySelectorAll('[data-p-tscen]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.scenarioMode = btn.dataset.pTscen;
      renderTeamsView(container, account);
    });
  });

  document.getElementById('p-syn-anchor')?.addEventListener('change', (e) => {
    state.synergyAnchorKey = e.target.value;
    state.synergyTeamSlots = ['', '', ''];
    renderTeamsView(container, account);
  });

  container.querySelectorAll('[data-p-syn-pick]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ck = btn.dataset.pSynPick;
      if (!ck || ck === anchorKey) return;
      const next = [...(state.synergyTeamSlots || ['', '', ''])];
      if (next.includes(ck)) return;
      const openIdx = next.findIndex((x) => !x);
      if (openIdx >= 0) next[openIdx] = ck;
      else next[2] = ck;
      state.synergyTeamSlots = next;
      renderTeamsView(container, account);
      animateTeamsEntrance(container);
    });
  });

  document.getElementById('p-syn-save-reel')?.addEventListener('click', async () => {
    if (readOnly || !anchorKey) return;
    const keys = [anchorKey, ...activeSlots].slice(0, 4);
    const anchorName = getCharacterMeta(anchorKey).name;
    const members = keys.map((ck, idx) => {
      const owned = charMap.get(ck);
      return {
        characterKey: ck,
        role: idx === 0 ? 'On-Field Carry' : 'Support',
        weaponKey: owned?.equippedWeapon?.key || ''
      };
    });
    const nextTeam = {
      id: `team_${Date.now()}`,
      name: `${anchorName} Squad`,
      archetype: 'Synergy Reel',
      members,
      testLab: { rotationFeel: '' }
    };
    state.teamsSubTab = 'reels';
    await saveTeams([...teams, nextTeam]);
    animateTeamsEntrance(container);
    showToast(`Saved ${nextTeam.name} to Saved Reels`);
  });

  container.querySelectorAll('[data-p-syn-slot]').forEach((sel) => {
    sel.addEventListener('change', () => {
      const idx = Number(sel.dataset.pSynSlot);
      const next = [...(state.synergyTeamSlots || ['', '', ''])];
      next[idx] = sel.value;
      state.synergyTeamSlots = next;
      renderTeamsView(container, account);
    });
  });

  document.getElementById('p-enemy-target')?.addEventListener('change', (e) => {
    state.selectedEnemyId = e.target.value;
    renderTeamsView(container, account);
  });
}

/* ---------- View 6: Vault ---------- */
const VAULT_CATEGORIES = [
  'All',
  'Ascension',
  'Enemy Drops',
  'Local Specialties',
  'Ingestibles',
  'Cooking',
  'Quest & Key'
];

function classifyVaultCategory(meta, key = '') {
  const raw = String(meta?.category || meta?.type || '').toLowerCase();
  const name = String(meta?.name || key || '').toLowerCase();
  if (/localspecialty|local specialty/.test(raw)) return 'Local Specialties';
  if (/cookingingredient|home_seed|fish_bait|ingredient/.test(raw)) return 'Cooking';
  if (/potion|consumable|material_food|spice_food|notice_add_hp|material_consume|food/.test(raw)) return 'Ingestibles';
  if (/characterandweaponenhancement|characterlevelup|material_common/.test(raw)) {
    if (/crown of insight|dream solvent|dust of azoth|billet/.test(name)) return 'Ascension';
    return 'Enemy Drops';
  }
  if (/charactertalent|weaponascension|characterascension|characterexp|weaponenhancement|forgingore|material_talent|elem_crystal|reliquary_material/.test(raw)) {
    return 'Ascension';
  }
  if (/quest|gadget|voucher|currency|sigil|glider|namecard|costume|furniture|bgm|gcg|photo|book|album|invite|widget|chest|trace|frame|firework|activity|fish_rod/.test(raw)) {
    return 'Quest & Key';
  }
  if (/teachings of|guide to|philosophies of|sliver|fragment|chunk|gemstone|hero's wit|adventurer's experience|wanderer's advice|enhancement ore/.test(name)) {
    return 'Ascension';
  }
  return 'Quest & Key';
}

const VAULT_NATION_CODES = {
  Mondstadt: 'MND',
  Liyue: 'LYE',
  Inazuma: 'INZ',
  Sumeru: 'SMR',
  Fontaine: 'FNT',
  Natlan: 'NTL',
  'Nod-Krai': 'NDK',
  Snezhnaya: 'SNZ',
  'Teyvat-Wide': 'TYV'
};

const VAULT_TCG_PLATES = {
  All: {
    plate: 'PLATE 01',
    title: 'Knights of Favonius Library',
    pos: '50% 36%',
    url: 'https://gi.yatta.moe/assets/UI/gcg/UI_Gcg_CardFace_Assist_Location_MdLibrary.png'
  },
  Ascension: {
    plate: 'PLATE 02',
    title: 'Timaeus · Alchemy Bench',
    pos: '50% 10%',
    url: 'https://gi.yatta.moe/assets/UI/gcg/UI_Gcg_CardFace_Assist_NPC_Timaeus.png'
  },
  'Enemy Drops': {
    plate: 'PLATE 03',
    title: "Katheryne · Adventurers' Guild",
    pos: '50% 8%',
    url: 'https://gi.yatta.moe/assets/UI/gcg/UI_Gcg_CardFace_Assist_NPC_Katheryne.png'
  },
  'Local Specialties': {
    plate: 'PLATE 04',
    title: 'Liyue Harbor Wharf',
    pos: '50% 38%',
    url: 'https://gi.yatta.moe/assets/UI/gcg/UI_Gcg_CardFace_Assist_Location_LiyueHarbor.png'
  },
  Ingestibles: {
    plate: 'PLATE 05',
    title: "Adeptus' Temptation",
    pos: '50% 42%',
    url: 'https://gi.yatta.moe/assets/UI/gcg/UI_Gcg_CardFace_Event_Food_XTQ.png'
  },
  Cooking: {
    plate: 'PLATE 06',
    title: 'Lotus Flower Crisp',
    pos: '50% 42%',
    url: 'https://gi.yatta.moe/assets/UI/gcg/UI_Gcg_CardFace_Event_Food_Lianhuasu.png'
  },
  'Quest & Key': {
    plate: 'PLATE 07',
    title: 'Liben · Rare Curios',
    pos: '50% 10%',
    url: 'https://gi.yatta.moe/assets/UI/gcg/UI_Gcg_CardFace_Assist_NPC_LiBen.png'
  }
};

function renderDeterministicBarcodeSvg(seedStr = 'AARU', width = 132, height = 22) {
  let h = 2166136261;
  const s = String(seedStr || 'AARU');
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const bars = [];
  let x = 2;
  // Guard bars
  bars.push(`<rect x="${x}" y="0" width="1.5" height="${height}" />`);
  x += 3;
  bars.push(`<rect x="${x}" y="0" width="1.5" height="${height}" />`);
  x += 4;
  while (x < width - 8) {
    h = Math.imul(h ^ (h >>> 15), 2246822519);
    const w = (Math.abs(h) % 3) + 1;
    const gap = (Math.abs(h >>> 4) % 2) + 1.5;
    if (x + w < width - 7) {
      bars.push(`<rect x="${x.toFixed(1)}" y="0" width="${w}" height="${height - 2}" />`);
    }
    x += w + gap;
  }
  bars.push(`<rect x="${width - 5}" y="0" width="1.5" height="${height}" />`);
  bars.push(`<rect x="${width - 2}" y="0" width="1.5" height="${height}" />`);
  return `<svg class="p-det-barcode" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" fill="currentColor" aria-hidden="true">${bars.join('')}</svg>`;
}

const VAULT_NATION_ORDER = {
  Mondstadt: 1,
  Liyue: 2,
  Inazuma: 3,
  Sumeru: 4,
  Fontaine: 5,
  Natlan: 6,
  'Nod-Krai': 7,
  Snezhnaya: 8,
  'Teyvat-Wide': 9
};

function classifyVaultNation(meta, key = '', vaultCat = '') {
  const raw = String(meta?.category || meta?.type || '');
  const m = raw.match(/localSpecialty([A-Za-z]+)/i);
  if (m) {
    const tag = m[1].toLowerCase();
    if (tag.includes('mondstadt')) return 'Mondstadt';
    if (tag.includes('liyue')) return 'Liyue';
    if (tag.includes('inazuma')) return 'Inazuma';
    if (tag.includes('sumeru')) return 'Sumeru';
    if (tag.includes('fontaine')) return 'Fontaine';
    if (tag.includes('natlan')) return 'Natlan';
    if (tag.includes('nodkrai')) return 'Nod-Krai';
    if (tag.includes('snezhnaya')) return 'Snezhnaya';
  }
  if (vaultCat === 'Enemy Drops') {
    const n = String(meta?.name || key || '').toLowerCase();
    if (/hilichurl|mask|arrowhead|scroll|horn|slime|nectar|insignia|fatui|ley line|chaos|bone shard|mist grass|sacrificial knife/.test(n)) {
      return 'Teyvat-Wide';
    }
    if (/handguard|spectral|concealed|polarizing|prism|statuette|storm beads|perpetual heart|smoldering pearl|dew of repudiation|dragonheir|riftborn/.test(n)) {
      return 'Inazuma';
    }
    if (/fungal|spore|pollen|red satin|red silk|red brocade|inactivated|dormant|robust|quelled creeper|majestic hooked|light guiding|pseudo-stamens|evergloom/.test(n)) {
      return 'Sumeru';
    }
    if (/meshing gear|mechanical spur|artificed|transoceanic|xenochromatic|drop of tainted|rift core|operat|fontemer|water that failed|tourbillon|emperor's resolution|fragment of a golden/.test(n)) {
      return 'Fontaine';
    }
    if (/saurian|fang|whistle|secret source|wayob|ignited|refractive|mark of the binding|gold-inscribed|overripe flamegranate|ensnaring gaze|talisman of the enigmatic/.test(n)) {
      return 'Natlan';
    }
    if (/wormwood|frost|cryo|snezh|tsar|fatui warrant|palace|winter|glacial/.test(n)) {
      return 'Snezhnaya';
    }
    if (/moon|lunar|nod-krai|frostmoon|wild hunt/.test(n)) {
      return 'Nod-Krai';
    }
    return 'Teyvat-Wide';
  }
  return '';
}

function renderVaultView(container, account) {
  const readOnly = isReadOnly();
  const disabled = readOnly ? 'disabled' : '';
  const inv = account.inventory || {};
  const queue = sortAndLabelPrefarmQueue(account.prefarmQueue || []);
  const sharedPool = calculatePrioritySharedPool(queue, inv, account.wallet || {}, getServerResetInfo(state.serverId).inGameDay || 'Monday');
  const neededMap = new Map((Array.isArray(sharedPool) ? sharedPool : []).map((i) => [i.key, i.neededTotal || 0]));

  const getInvCount = (val) => {
    if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
    if (val && typeof val === 'object') return Number(val.count ?? val.raw_count ?? 0) || 0;
    return Number(val || 0) || 0;
  };

  const rows = Object.entries(inv)
    .map(([key, val]) => {
      const meta = getMaterialMeta(key);
      const needed = neededMap.get(key) || 0;
      const owned = getInvCount(val);
      const category = classifyVaultCategory(meta, key);
      const nation = classifyVaultNation(meta, key, category);
      return {
        key,
        name: meta?.name || key,
        rarity: Number(meta?.rarity || 3),
        rawCategory: meta?.category || 'Material',
        category,
        nation,
        owned,
        needed,
        net: owned - needed
      };
    })
    .sort((a, b) => b.needed - a.needed || b.rarity - a.rarity || a.name.localeCompare(b.name));

  if (!VAULT_CATEGORIES.includes(state.vaultCategory)) state.vaultCategory = 'All';
  const deficitCount = rows.filter((r) => r.needed > 0 && r.net < 0).length;
  const specialtyCount = rows.filter((r) => r.category === 'Local Specialties').length;

  container.innerHTML = `
    <section class="p-panel p-vault-warehouse-hero" aria-label="Archive Warehouse Overview">
      <div class="p-vault-wh-left">
        <div class="p-vault-wh-head">
          <h2 class="proto-view-title p-vault-wh-title">Archive Warehouse</h2>
          ${renderArchiveFreshnessStampHtml(account, readOnly)}
        </div>
        <div class="p-vault-wh-ledger mono">
          <span><strong>${rows.length}</strong> CATALOGUED</span>
          <span class="${deficitCount ? 'text-coral' : 'text-mint'}"><strong>${deficitCount}</strong> QUEUE DEFICITS</span>
          <span><strong>${specialtyCount}</strong> SPECIALTIES</span>
        </div>
        <div class="p-vault-wh-controls">
          <div class="p-filter-pills" role="group" aria-label="Material categories">
            ${VAULT_CATEGORIES.map(
              (cat) =>
                `<button type="button" class="p-pill-btn ${state.vaultCategory === cat ? 'active' : ''}" data-p-vcat="${esc(cat)}" aria-pressed="${state.vaultCategory === cat}">${esc(cat)}</button>`
            ).join('')}
          </div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <select id="p-vault-sort" class="proto-select" style="width:auto;min-width:130px;" aria-label="Sort vault items">
              <option value="needed" ${state.vaultSortKey === 'needed' ? 'selected' : ''}>Sort: Needed</option>
              <option value="region" ${state.vaultSortKey === 'region' ? 'selected' : ''}>Sort: Region</option>
              <option value="owned" ${state.vaultSortKey === 'owned' ? 'selected' : ''}>Sort: In Bag</option>
              <option value="rarity" ${state.vaultSortKey === 'rarity' ? 'selected' : ''}>Sort: Rarity</option>
              <option value="name" ${state.vaultSortKey === 'name' ? 'selected' : ''}>Sort: Name</option>
            </select>
            <input type="search" id="p-vault-search" class="proto-search" style="max-width:220px;" placeholder="Filter materials or nation..." aria-label="Filter materials" value="${esc(state.vaultSearch)}" />
          </div>
        </div>
      </div>
      <figure class="p-vault-tcg-plate" id="p-vault-tcg-plate" aria-label="Teyvat Archival Illustration">
        <span class="p-crop p-crop-tl" aria-hidden="true">+</span>
        <span class="p-crop p-crop-tr" aria-hidden="true">+</span>
        <span class="p-crop p-crop-bl" aria-hidden="true">+</span>
        <span class="p-crop p-crop-br" aria-hidden="true">+</span>
        <div class="p-vault-tcg-img-wrap">
          <img src="${esc((VAULT_TCG_PLATES[state.vaultCategory] || VAULT_TCG_PLATES.All).url)}" alt="${esc((VAULT_TCG_PLATES[state.vaultCategory] || VAULT_TCG_PLATES.All).title)}" style="object-position:${esc((VAULT_TCG_PLATES[state.vaultCategory] || VAULT_TCG_PLATES.All).pos || '50% 18%')};" loading="lazy" />
          <div class="p-hud-halftone" aria-hidden="true"></div>
        </div>
        <figcaption class="mono">
          <strong class="text-gold">${esc((VAULT_TCG_PLATES[state.vaultCategory] || VAULT_TCG_PLATES.All).plate)}</strong>
          <span>${esc((VAULT_TCG_PLATES[state.vaultCategory] || VAULT_TCG_PLATES.All).title).toUpperCase()}</span>
        </figcaption>
      </figure>
    </section>

    <div class="p-vault-meta-bar">
      <div id="p-vault-count" class="muted mono" style="font-size:12px;"></div>
    </div>
    <div id="p-vault-grid" class="p-vault-grid"></div>
  `;

  const commitMat = async (key, val) => {
    if (readOnly) return;
    const nextCount = Math.max(0, Number(val || 0));
    const prev = account.inventory[key];
    account.inventory[key] = prev && typeof prev === 'object' ? { ...prev, count: nextCount } : { count: nextCount };
    const rowObj = rows.find((x) => x.key === key);
    if (rowObj) {
      rowObj.owned = nextCount;
      rowObj.net = nextCount - rowObj.needed;
    }
    try {
      if (!state.isPreviewDemo) {
        await saveAccountSection(state.sessionUser, 'inventory', account.inventory);
      }
      recordDataStamp('edit', 'VAULT');
    } catch (err) {
      showToast(`Vault save failed: ${err.message}`);
    }
  };

  const openVaultInspector = async (rowObj, triggerEl) => {
    const modal = document.getElementById('proto-artifact-modal');
    const titleEl = document.getElementById('proto-artifact-title');
    const bodyEl = document.getElementById('proto-artifact-body');
    if (!modal || !titleEl || !bodyEl) return;

    titleEl.textContent = rowObj.name;
    const renderBody = (details, loading = false) => {
      const rawDesc = details?.description || (loading ? 'Loading archive entry...' : 'No archive description available.');
      const desc = String(rawDesc)
        .replace(/\\n/g, '\n')
        .replace(/<\/?(?:color|i|b)[^>]*>/gi, '')
        .trim();
      const sources = (Array.isArray(details?.sources) ? details.sources : [])
        .map((s) => (/^Placeholder\s*[-–]\s*Craftable/i.test(String(s)) ? 'Crafted at Alchemy Bench' : String(s).replace(/\\n/g, ' ').trim()))
        .filter(Boolean);
      bodyEl.innerHTML = `
        <div class="p-vault-modal-hero" data-rarity="${rowObj.rarity}">
          <div class="p-vault-modal-icon">${renderAssetIcon('materials', rowObj.key, rowObj.name, 'icon-md')}</div>
          <div style="min-width:0;flex:1;">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
              <span class="p-stamp mono">${esc(rowObj.category)}</span>
              <span class="mono text-gold">${'★'.repeat(Math.max(1, Math.min(5, rowObj.rarity)))}</span>
              ${rowObj.needed ? `<span class="p-stamp ${rowObj.net < 0 ? 'p-stamp-coral' : 'p-stamp-mint'} mono">${rowObj.net < 0 ? `NEED ${Math.abs(rowObj.net).toLocaleString()} MORE` : 'QUEUE COVERED ✓'}</span>` : ''}
            </div>
            <div class="p-vault-modal-bag">
              <span class="muted" style="font-size:12px;">In Bag</span>
              <input type="number" min="0" id="p-vm-count" class="p-vault-input mono" value="${rowObj.owned}" ${disabled} />
              ${!readOnly ? `<button type="button" class="p-btn p-btn-outline p-btn-xs mono" data-vm-delta="1">+1</button><button type="button" class="p-btn p-btn-outline p-btn-xs mono" data-vm-delta="10">+10</button>` : ''}
            </div>
          </div>
        </div>
        <div class="p-vault-modal-sec">
          <div class="p-vault-modal-lbl mono">DESCRIPTION</div>
          <p class="p-vault-modal-desc">${esc(desc)}</p>
        </div>
        ${
          sources.length
            ? `<div class="p-vault-modal-sec">
                 <div class="p-vault-modal-lbl mono">${rowObj.category === 'Local Specialties' ? 'WHERE TO GATHER' : 'SOURCES &amp; LOCATIONS'}</div>
                 <ul class="p-strategy-bullets">
                   ${sources.map((s) => `<li>${esc(s)}</li>`).join('')}
                 </ul>
               </div>`
            : loading
              ? ''
              : `<div class="p-vault-modal-sec"><div class="p-vault-modal-lbl mono">SOURCES</div><div class="muted" style="font-size:12.5px;">No location data listed for this item.</div></div>`
        }
        <div class="p-vault-modal-barcode-row mono">
          <span>CAT № ${esc((VAULT_NATION_CODES[rowObj.nation] || 'ARC'))}-${esc(String(rowObj.key).slice(0, 6).toUpperCase())}</span>
          ${renderDeterministicBarcodeSvg(rowObj.key, 124, 20)}
        </div>
      `;
      const inp = document.getElementById('p-vm-count');
      inp?.addEventListener('change', async () => {
        await commitMat(rowObj.key, inp.value);
        renderVaultGrid();
      });
      bodyEl.querySelectorAll('[data-vm-delta]').forEach((b) => {
        b.addEventListener('click', async () => {
          const next = Math.max(0, rowObj.owned + Number(b.dataset.vmDelta || 1));
          if (inp) inp.value = String(next);
          await commitMat(rowObj.key, next);
          renderVaultGrid();
        });
      });
    };

    renderBody(null, true);
    modal._openModal?.(triggerEl);
    const details = await getMaterialDetails(rowObj.key);
    if (!modal.hidden && titleEl.textContent === rowObj.name) {
      renderBody(details, false);
    }
  };

  const syncCatPills = () => {
    container.querySelectorAll('.p-filter-pills [data-p-vcat]').forEach((b) => {
      const active = b.dataset.pVcat === state.vaultCategory;
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', String(active));
    });
  };

  const renderVaultGrid = () => {
    const grid = document.getElementById('p-vault-grid');
    if (!grid) return;
    const sk = state.vaultSortKey || 'needed';
    const q = state.vaultSearch.trim().toLowerCase();
    const filtered = rows
      .filter((r) => state.vaultCategory === 'All' || r.category === state.vaultCategory)
      .filter((r) => !q || r.name.toLowerCase().includes(q) || r.category.toLowerCase().includes(q) || (r.nation || '').toLowerCase().includes(q))
      .sort((a, b) => {
        if (sk === 'region' || (state.vaultCategory === 'Local Specialties' && sk === 'needed' && !a.needed && !b.needed)) {
          const na = VAULT_NATION_ORDER[a.nation] || 99;
          const nb = VAULT_NATION_ORDER[b.nation] || 99;
          return na - nb || b.needed - a.needed || a.name.localeCompare(b.name);
        }
        if (sk === 'name') return a.name.localeCompare(b.name);
        if (sk === 'rarity') return b.rarity - a.rarity || b.owned - a.owned || a.name.localeCompare(b.name);
        if (sk === 'owned') return b.owned - a.owned || a.name.localeCompare(b.name);
        return b.needed - a.needed || b.rarity - a.rarity || a.name.localeCompare(b.name);
      });

    const countEl = document.getElementById('p-vault-count');
    if (countEl) {
      countEl.textContent = `${filtered.length} ITEMS · ${state.vaultCategory.toUpperCase()} · CLICK ANY ITEM FOR DESCRIPTION & LOCATIONS`;
    }

    grid.innerHTML = filtered.length
      ? filtered
          .map((r) => {
            const nationSlug = r.nation ? r.nation.toLowerCase().replace(/[^a-z]/g, '') : '';
            const natCode = r.nation ? VAULT_NATION_CODES[r.nation] || '' : '';
            const headLabel = natCode ? `${natCode} · ${r.nation}` : r.category;
            return `
            <button type="button" class="p-vault-tile ${r.needed && r.net < 0 ? 'is-deficit' : ''}" data-rarity="${r.rarity}" ${nationSlug ? `data-nation="${nationSlug}"` : ''} data-p-vopen="${esc(r.key)}">
              <div class="p-vault-tile-head">
                <span class="p-vault-tile-cat mono">${esc(headLabel)}</span>
                ${
                  r.needed
                    ? `<span class="mono ${r.net < 0 ? 'text-coral' : 'text-mint'}">${r.net < 0 ? r.net.toLocaleString() : '✓'}</span>`
                    : `<span class="mono muted">${r.rarity}★</span>`
                }
              </div>
              <div class="p-vault-tile-body">
                ${renderAssetIcon('materials', r.key, r.name, 'icon-sm')}
                <strong class="p-vault-tile-name">${esc(r.name)}</strong>
              </div>
              <div class="p-vault-tile-foot mono">
                <span class="muted">BAG</span>
                <span>${r.owned.toLocaleString()}</span>
              </div>
            </button>`;
          })
          .join('')
      : '<div class="p-panel muted" style="grid-column:1/-1;">No materials match your filter.</div>';

    grid.querySelectorAll('[data-p-vopen]').forEach((tile) => {
      tile.addEventListener('click', () => {
        const rowObj = rows.find((x) => x.key === tile.dataset.pVopen);
        if (rowObj) openVaultInspector(rowObj, tile);
      });
    });
  };

  renderVaultGrid();

  container.querySelectorAll('[data-p-open-import]').forEach((btn) => {
    btn.addEventListener('click', () => document.getElementById('proto-open-import')?.click());
  });
  container.querySelectorAll('[data-p-vcat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.vaultCategory = btn.dataset.pVcat;
      syncCatPills();
      const plate = VAULT_TCG_PLATES[state.vaultCategory] || VAULT_TCG_PLATES.All;
      const plateEl = document.getElementById('p-vault-tcg-plate');
      if (plateEl) {
        const img = plateEl.querySelector('img');
        const cap = plateEl.querySelector('figcaption');
        if (img) {
          img.src = plate.url;
          img.alt = plate.title;
          img.style.objectPosition = plate.pos || '50% 18%';
        }
        if (cap) {
          cap.innerHTML = `<strong class="text-gold">${esc(plate.plate)}</strong><span>${esc(plate.title).toUpperCase()}</span>`;
        }
      }
      renderVaultGrid();
    });
  });
  document.getElementById('p-vault-sort')?.addEventListener('change', (e) => {
    state.vaultSortKey = e.target.value;
    renderVaultGrid();
  });
  const debouncedVaultRender = debounce(renderVaultGrid, 110);
  document.getElementById('p-vault-search')?.addEventListener('input', (e) => {
    state.vaultSearch = e.target.value;
    debouncedVaultRender();
  });
}

let mobileAppPromise = null;
function isMobileAppMode() {
  return document.documentElement.dataset.aaruMode === 'mobile';
}

function renderDesktopView(container, account) {
  if (state.activeTab === 'hud') {
    renderTodayView(container, account);
    animateTodayEntrance(container);
  } else if (state.activeTab === 'prefarm') {
    renderPrefarmView(container, account);
    animatePrefarmEntrance(container);
  } else if (state.activeTab === 'roster') {
    renderRosterView(container, account);
    if (state.inspectedCharKey) animateDossierHero(container);
  } else if (state.activeTab === 'armory') {
    renderArmoryView(container, account);
  } else if (state.activeTab === 'teams') {
    renderTeamsView(container, account);
    animateTeamsEntrance(container);
  } else if (state.activeTab === 'vault') {
    renderVaultView(container, account);
  }
}

function renderActiveView() {
  const container = document.getElementById('proto-main');
  const account = getActiveAccount();
  if (!container || !account) return;

  if (isMobileAppMode()) {
    const targetTab = state.activeTab;
    const ctx = {
      state,
      esc,
      formatCompact,
      formatShortStatKey,
      splitPascalSet,
      renderRefinementPips,
      openWeaponInspector,
      debounce,
      setActiveTab,
      showToast,
      renderActiveView,
      readOnly: isReadOnly(),
      classifyVaultCategory,
      getMaterialMeta,
      getMaterialDetails,
      commitInventoryItem: async (key, nextCount) => {
        if (isReadOnly()) return;
        const clean = Math.max(0, Number(nextCount || 0));
        const prev = account.inventory[key];
        account.inventory[key] = prev && typeof prev === 'object' ? { ...prev, count: clean } : { count: clean };
        if (state.isPreviewDemo) return;
        try {
          await saveAccountSection(state.sessionUser, 'inventory', account.inventory);
          recordDataStamp('edit', 'VAULT');
        } catch (err) {
          showToast(`Vault save failed: ${err.message}`);
        }
      },
      commitQueue: (nextQueue, { debounceMs = 0 } = {}) => {
        account.prefarmQueue = nextQueue;
        renderActiveView();
        if (state.isPreviewDemo) return;
        const persist = async () => {
          try {
            await saveAccountSection(state.sessionUser, 'prefarmQueue', account.prefarmQueue);
          } catch (err) {
            showToast(`Prefarm save failed: ${err.message}`);
          }
        };
        if (debounceMs > 0) {
          clearTimeout(state.prefarmSaveTimer);
          state.prefarmSaveTimer = setTimeout(persist, debounceMs);
        } else {
          clearTimeout(state.prefarmSaveTimer);
          persist();
        }
      },
      renderDesktopFallback: () => renderDesktopView(container, account),
      refreshAccountData: async () => {
        if (state.isPreviewDemo || isOfflineMode() || !state.sessionUser) {
          renderActiveView();
          showToast('Archive refreshed');
          return;
        }
        try {
          if (state.viewingPartner && state.partnerUser) {
            const partnerAcc = await fetchPartnerAccount(state.partnerUser);
            state.partnerAccount = partnerAcc?.account || partnerAcc;
          } else {
            const fresh = await restoreAccountSession(state.sessionUser);
            if (fresh?.account) await applySession(fresh);
          }
          updateChrome();
          renderActiveView();
          showToast('Archive synced');
        } catch (err) {
          if (isSessionExpiredError(err)) {
            handleSessionExpired('Your session expired (6h limit). Please sign in again.');
            return;
          }
          showToast(`Refresh failed: ${err.message}`, { isError: true });
        }
      }
    };
    mobileAppPromise ||= import('./mobile-app.js?v=20261128m6');
    mobileAppPromise
      .then((mod) => {
        if (state.activeTab !== targetTab) return;
        mod.renderMobileView(targetTab, container, account, ctx);
      })
      .catch((err) => {
        console.error('Mobile Web-App render failed, falling back to desktop view:', err);
        renderDesktopView(container, account);
      });
    return;
  }

  try {
    renderDesktopView(container, account);
  } catch (err) {
    console.error('Prototype view render failed:', err);
    container.innerHTML = `<div class="p-panel text-coral">Render error in ${esc(state.activeTab)}: ${esc(err.message)}</div>`;
  }
}

/* ---------- Shell Interactions (Quick Jump, Modals, Auth) ---------- */
function setupQuickJump() {
  const input = document.getElementById('proto-quick-jump');
  const menu = document.getElementById('proto-jump-results');
  if (!input || !menu) return;

  document.addEventListener('keydown', (e) => {
    const inField = document.activeElement?.tagName === 'INPUT' || document.activeElement?.tagName === 'TEXTAREA' || document.activeElement?.tagName === 'SELECT';
    if (e.key === '/' && !inField) {
      e.preventDefault();
      input.focus();
      return;
    }
    if (e.key === 'Escape' && !inField && state.activeTab === 'hud' && state.focusedTargetId) {
      const openModal = document.querySelector('.p-modal-backdrop:not([hidden])');
      if (!openModal && menu.hidden) {
        state.focusedTargetId = null;
        renderActiveView();
      }
    }
  });

  const closeJump = () => {
    menu.hidden = true;
    input.setAttribute('aria-expanded', 'false');
  };

  let jumpIdx = -1;
  input.addEventListener('input', () => {
    const q = input.value.trim().toLowerCase();
    jumpIdx = -1;
    if (!q) {
      closeJump();
      return;
    }
    const account = getActiveAccount();
    const allCharKeys = [...new Set([...(account?.characters || []).map((c) => c.key), ...getAllCharacterKeys()])];
    const chars = allCharKeys
      .map((key) => ({ type: 'char', key, label: getCharacterMeta(key).name }))
      .filter((x) => matchesCharacterQuery(x.key, x.label, q))
      .slice(0, 5);
    const mats = Object.keys(account?.inventory || {})
      .map((k) => ({ type: 'mat', key: k, label: getMaterialMeta(k)?.name || k }))
      .filter((x) => x.label.toLowerCase().includes(q))
      .slice(0, 4);

    const hits = [...chars, ...mats];
    if (!hits.length) {
      closeJump();
      return;
    }
    menu.innerHTML = hits
      .map(
        (h) =>
          `<button type="button" class="proto-jump-item" role="option" data-jtype="${h.type}" data-jkey="${esc(h.key)}" data-jlabel="${esc(h.label)}"><span>${esc(h.label)}</span><span class="muted">${h.type === 'char' ? 'Characters' : 'Vault'}</span></button>`
      )
      .join('');
    menu.hidden = false;
    input.setAttribute('aria-expanded', 'true');

    menu.querySelectorAll('.proto-jump-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        closeJump();
        input.value = '';
        if (btn.dataset.jtype === 'char') {
          state.inspectedCharKey = btn.dataset.jkey;
          setActiveTab('roster');
        } else {
          state.vaultCategory = 'All';
          state.vaultSearch = btn.dataset.jlabel;
          setActiveTab('vault');
        }
      });
    });
  });

  input.addEventListener('keydown', (e) => {
    if (menu.hidden) return;
    const opts = [...menu.querySelectorAll('.proto-jump-item')];
    if (e.key === 'Escape') {
      closeJump();
    } else if (e.key === 'ArrowDown' && opts.length) {
      e.preventDefault();
      jumpIdx = (jumpIdx + 1) % opts.length;
      opts.forEach((o, i) => o.classList.toggle('is-selected', i === jumpIdx));
    } else if (e.key === 'ArrowUp' && opts.length) {
      e.preventDefault();
      jumpIdx = (jumpIdx - 1 + opts.length) % opts.length;
      opts.forEach((o, i) => o.classList.toggle('is-selected', i === jumpIdx));
    } else if (e.key === 'Enter' && jumpIdx >= 0 && opts[jumpIdx]) {
      e.preventDefault();
      opts[jumpIdx].click();
    }
  });

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.proto-search-wrap')) closeJump();
  });
}

let openImportWithTextFn = null;
let lastFolderCheckMs = 0;

async function checkExportFolderBanner({ requestPermission = false, quiet = true } = {}) {
  const banner = document.getElementById('proto-scan-banner');
  if (!banner) return;
  if (!state.sessionUser || isReadOnly() || !isExportFolderSupported()) {
    banner.hidden = true;
    banner.innerHTML = '';
    return;
  }

  lastFolderCheckMs = Date.now();
  const res = await scanLinkedFolder(state.sessionUser, { requestPermission });

  if (res.status === 'new_scan' && (!res.isDismissed || !quiet)) {
    const age = formatRelativeScanAge(res.lastModified);
    banner.hidden = false;
    banner.innerHTML = `
      <div class="p-scan-banner-info">
        <span class="p-badge p-badge-mint mono">NEW SCAN</span>
        <span><strong class="mono">${esc(res.fileName)}</strong> <span class="muted">(${esc(age)} in ${esc(res.folderName)})</span></span>
      </div>
      <div class="p-scan-banner-actions">
        <button type="button" class="p-btn p-btn-primary p-btn-sm" id="p-scan-review-btn">Review &amp; Sync</button>
        <button type="button" class="p-btn p-btn-ghost p-btn-sm" id="p-scan-dismiss-btn">Dismiss</button>
      </div>
    `;
    banner.querySelector('#p-scan-review-btn')?.addEventListener('click', async () => {
      try {
        const text = await res.file.text();
        openImportWithTextFn?.(text, { fileName: res.fileName, lastModified: res.lastModified });
      } catch (err) {
        showToast(`Could not read ${res.fileName}: ${err.message}`, { isError: true });
      }
    });
    banner.querySelector('#p-scan-dismiss-btn')?.addEventListener('click', () => {
      setFolderConfig(state.sessionUser, { dismissedMs: res.lastModified });
      banner.hidden = true;
    });
    return;
  }

  if (res.status === 'needs_permission') {
    banner.hidden = false;
    banner.innerHTML = `
      <div class="p-scan-banner-info">
        <span class="p-badge mono">EXPORT FOLDER</span>
        <span class="muted">Linked to <strong style="color:var(--p-text);">${esc(res.folderName)}</strong> — grant read access to check for new Irminsul scans.</span>
      </div>
      <div class="p-scan-banner-actions">
        <button type="button" class="p-btn p-btn-outline p-btn-sm" id="p-scan-reauth-btn">Check Folder</button>
        <button type="button" class="p-btn p-btn-ghost p-btn-sm" id="p-scan-hide-btn">Hide</button>
      </div>
    `;
    banner.querySelector('#p-scan-reauth-btn')?.addEventListener('click', () => {
      checkExportFolderBanner({ requestPermission: true, quiet: false });
    });
    banner.querySelector('#p-scan-hide-btn')?.addEventListener('click', () => {
      banner.hidden = true;
    });
    return;
  }

  banner.hidden = true;
  if (!quiet) {
    if (res.status === 'up_to_date') showToast(`Export folder is up to date (${res.fileName})`);
    else if (res.status === 'empty') showToast(res.filterText ? `No .json files matching "${res.filterText}" in ${res.folderName}` : `No .json files found in ${res.folderName}`);
    else if (res.status === 'error') showToast(res.error || 'Could not read export folder', { isError: true });
  }
}

function setupModals() {
  const bindBackdropModal = (modalId, openBtnIds, closeBtnId, onOpen) => {
    const modal = document.getElementById(modalId);
    if (!modal) return;
    let lastTrigger = null;
    const ids = Array.isArray(openBtnIds) ? openBtnIds : [openBtnIds];
    const open = (trigger) => {
      lastTrigger = trigger || document.activeElement;
      if (onOpen) onOpen();
      modal.hidden = false;
      const body = modal.querySelector('.p-modal-body');
      if (body) body.scrollTop = 0;
      const focusTarget = modal.querySelector('button, input, select, textarea, [href]');
      focusTarget?.focus({ preventScroll: true });
    };
    const close = () => {
      modal.hidden = true;
      modal.classList.remove('is-file-drawer');
      if (modal._drawerKeyHandler) {
        document.removeEventListener('keydown', modal._drawerKeyHandler);
        modal._drawerKeyHandler = null;
      }
      modal._onCloseHook?.();
      modal._onCloseHook = null;
      lastTrigger?.focus?.();
    };
    modal._openModal = open;
    modal._closeModal = close;
    modal._setLastTrigger = (el) => {
      if (el) lastTrigger = el;
    };
    ids.forEach((id) => {
      document.getElementById(id)?.addEventListener('click', (e) => open(e.currentTarget));
    });
    document.getElementById(closeBtnId)?.addEventListener('click', close);
    modal.addEventListener('click', (e) => {
      if (e.target === modal) close();
    });
    modal.addEventListener('keydown', (e) => {
      if (e.key !== 'Tab' || modal.hidden) return;
      const focusables = [...modal.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href]')];
      if (!focusables.length) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !modal.hidden) close();
    });
  };

  bindBackdropModal('proto-server-modal', 'proto-server-btn', 'proto-close-server');
  bindBackdropModal('proto-weapon-modal', [], 'proto-close-weapon');
  bindBackdropModal('proto-artifact-modal', [], 'proto-close-artifact');
  document.querySelectorAll('[data-pserver]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.serverId = btn.dataset.pserver;
      if (state.sessionUser) localStorage.setItem(`aaru_server_${state.sessionUser}`, state.serverId);
      document.getElementById('proto-server-modal')._closeModal?.();
      updateChrome();
      renderActiveView();
    });
  });

  bindBackdropModal('proto-system-modal', ['proto-open-system', 'proto-mobile-menu-btn'], 'proto-close-system', async () => {
    const st = getCatalogStatus();
    const body = document.getElementById('proto-system-body');
    if (!body) return;
    const acctOpts = document.getElementById('proto-account-select')?.innerHTML || '';
    const appVer = window.GENSHIN_SHEET_CONFIG?.APP_VERSION || 'v3.1.0';
    const canLinkFolder = isExportFolderSupported() && !isReadOnly() && Boolean(state.sessionUser);
    const linkedHandle = canLinkFolder ? await loadFolderHandle(state.sessionUser) : null;
    const folderCfg = canLinkFolder ? getFolderConfig(state.sessionUser) : null;
    body.innerHTML = `
      <div class="p-row"><span>App Version</span><strong class="mono">${esc(appVer)}</strong></div>
      <div class="p-row"><span>Catalog Source</span><strong class="mono">${esc(st.source || 'snapshot')}</strong></div>
      <div class="p-row"><span>Game Data</span><strong class="mono">${esc(st.lunarisVer || '—')}</strong></div>
      <button type="button" id="p-refresh-cat" class="p-btn p-btn-outline">Refresh Live Catalog</button>
      <div style="border-top:1px solid var(--p-border);padding-top:12px;display:flex;flex-direction:column;gap:8px;">
        <label class="proto-field">
          <span>Interface Mode</span>
          <select id="p-modal-view-mode" class="proto-select">
            <option value="auto" ${(localStorage.getItem('aaru_view_mode') || 'auto') === 'auto' ? 'selected' : ''}>Auto (Phone / Touch)</option>
            <option value="mobile" ${localStorage.getItem('aaru_view_mode') === 'mobile' ? 'selected' : ''}>Mobile App</option>
            <option value="desktop" ${localStorage.getItem('aaru_view_mode') === 'desktop' ? 'selected' : ''}>Desktop Observatory</option>
          </select>
        </label>
        <label class="proto-field">
          <span>Account View</span>
          <select id="p-modal-acct-select" class="proto-select">${acctOpts}</select>
        </label>
        ${
          canLinkFolder
            ? `<div class="p-folder-box">
                 <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
                   <span class="mono" style="font-size:11px;letter-spacing:0.06em;color:var(--p-gold);">IRMINSUL EXPORT FOLDER</span>
                   ${linkedHandle ? `<span class="p-badge p-badge-mint mono">${esc(linkedHandle.name || 'Linked')}</span>` : `<span class="muted mono" style="font-size:11px;">Not linked</span>`}
                 </div>
                 ${
                   linkedHandle
                     ? `<label class="proto-field">
                          <span>Filename Filter (optional, for shared PCs)</span>
                          <input id="p-folder-filter" type="text" placeholder="e.g. luna or roy (blank = any .json)" value="${esc(folderCfg?.filterText || '')}" />
                        </label>
                        <div style="display:flex;gap:6px;flex-wrap:wrap;">
                          <button type="button" id="p-folder-check" class="p-btn p-btn-primary p-btn-sm" style="flex:1;">Check Now</button>
                          <button type="button" id="p-folder-change" class="p-btn p-btn-outline p-btn-sm">Change</button>
                          <button type="button" id="p-folder-unlink" class="p-btn p-btn-ghost p-btn-sm" style="color:var(--p-coral);">Unlink</button>
                        </div>`
                     : `<p class="muted" style="margin:0;font-size:12px;line-height:1.4;">Link your local Irminsul output folder so AaruDB spots new scans automatically on login.</p>
                        <button type="button" id="p-folder-link" class="p-btn p-btn-outline p-btn-sm">Link Export Folder</button>`
                 }
               </div>`
            : ''
        }
        ${isAdminUser() ? '<button type="button" id="p-modal-create-invite-btn" class="p-btn p-btn-outline">+ Generate Invite Link (48h)</button>' : ''}
        <button type="button" id="p-modal-import-btn" class="p-btn p-btn-primary">+ Import GOOD</button>
        <div style="display:flex;gap:8px;">
          <a href="./legacy.html" class="p-btn p-btn-outline" style="flex:1;">Classic UI</a>
          <button type="button" id="p-modal-logout-btn" class="p-btn p-btn-outline" style="flex:1;">Sign out</button>
        </div>
      </div>
  `;
    document.getElementById('p-folder-link')?.addEventListener('click', async () => {
      try {
        const { folderName } = await pickAndLinkExportFolder(state.sessionUser);
        showToast(`Linked export folder: ${folderName}`);
        document.getElementById('proto-system-modal')._closeModal?.();
        await checkExportFolderBanner({ requestPermission: true, quiet: false });
      } catch (err) {
        if (err?.name !== 'AbortError') showToast(err?.message || 'Could not link folder', { isError: true });
      }
    });
    document.getElementById('p-folder-change')?.addEventListener('click', async () => {
      try {
        const { folderName } = await pickAndLinkExportFolder(state.sessionUser);
        showToast(`Updated export folder: ${folderName}`);
        document.getElementById('proto-system-modal')._closeModal?.();
        await checkExportFolderBanner({ requestPermission: true, quiet: false });
      } catch (err) {
        if (err?.name !== 'AbortError') showToast(err?.message || 'Could not link folder', { isError: true });
      }
    });
    document.getElementById('p-folder-filter')?.addEventListener('input', (e) => {
      setFolderConfig(state.sessionUser, { filterText: e.target.value.trim(), dismissedMs: 0 });
    });
    document.getElementById('p-folder-check')?.addEventListener('click', async () => {
      document.getElementById('proto-system-modal')._closeModal?.();
      await checkExportFolderBanner({ requestPermission: true, quiet: false });
    });
    document.getElementById('p-folder-unlink')?.addEventListener('click', async () => {
      await clearFolderHandle(state.sessionUser);
      clearFolderConfig(state.sessionUser);
      const b = document.getElementById('proto-scan-banner');
      if (b) b.hidden = true;
      document.getElementById('proto-system-modal')._closeModal?.();
      showToast('Unlinked export folder');
    });
    document.getElementById('p-modal-view-mode')?.addEventListener('change', (e) => {
      const nextMode = e.target.value;
      try {
        localStorage.setItem('aaru_view_mode', nextMode);
      } catch {
        // ignore storage errors
      }
      const url = new URL(window.location.href);
      url.searchParams.delete('view');
      window.location.href = url.toString();
    });
    document.getElementById('p-modal-create-invite-btn')?.addEventListener('click', (e) => {
      handleCreateInviteClick(e.currentTarget);
    });
    document.getElementById('p-refresh-cat')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = 'Refreshing...';
      try {
        await refreshLiveCatalog();
        renderActiveView();
        showToast('Catalog refreshed');
      } catch (err) {
        showToast(`Catalog refresh failed: ${err.message}`);
      } finally {
        btn.disabled = false;
        btn.textContent = 'Refresh Live Catalog';
      }
    });
    document.getElementById('p-modal-acct-select')?.addEventListener('change', (e) => {
      const sideSel = document.getElementById('proto-account-select');
      if (sideSel) {
        sideSel.value = e.target.value;
        sideSel.dispatchEvent(new Event('change'));
      }
      document.getElementById('proto-system-modal')._closeModal?.();
    });
    document.getElementById('p-modal-import-btn')?.addEventListener('click', () => {
      document.getElementById('proto-system-modal')._closeModal?.();
      document.getElementById('proto-open-import')?.click();
    });
    document.getElementById('p-modal-logout-btn')?.addEventListener('click', () => {
      document.getElementById('proto-system-modal')._closeModal?.();
      document.getElementById('proto-logout')?.click();
    });
  });

  bindBackdropModal('proto-import-modal', 'proto-open-import', 'proto-close-import');
  const dropzone = document.getElementById('proto-dropzone');
  const fileInput = document.getElementById('proto-file-input');
  const pasteArea = document.getElementById('proto-good-paste');
  const previewBox = document.getElementById('proto-import-preview');
  const commitBtn = document.getElementById('proto-commit-import');

  const processRaw = (rawText, sourceFileMeta = null) => {
    try {
      const parsed = JSON.parse(rawText);
      validateGoodV3(parsed);
      const diff = computeGoodImportDiff(state.ownAccount, parsed);
      const rosterGuard = evaluateAccountRosterMatch(state.ownAccount, parsed);
      state.pendingGoodImport = { raw: parsed, diff, sourceFileMeta };
      const sampleLines = [
        ...diff.charChanges.slice(0, 6).map((c) => `CHAR [${c.type.toUpperCase()}]: ${c.key} ${c.fromLevel ? `Lv.${c.fromLevel} → ` : ''}Lv.${c.toLevel}`),
        ...diff.matChanges.slice(0, 4).map((m) => `MAT: ${m.key} ${m.from ?? 0} → ${m.to}`)
      ];
      previewBox.innerHTML = `
        ${
          rosterGuard.mismatch
            ? `<div class="p-import-mismatch-warn" role="alert"><strong>⚠ Account Mismatch Warning:</strong> ${esc(rosterGuard.reason)}</div>`
            : ''
        }
        ${
          sourceFileMeta?.fileName
            ? `<div class="mono muted" style="font-size:11.5px;margin-bottom:8px;">File: <strong style="color:var(--p-text);">${esc(sourceFileMeta.fileName)}</strong></div>`
            : ''
        }
        <div class="p-diff-summary">
          <div class="p-diff-row">
            <span class="p-diff-label">Source</span>
            <span class="p-diff-val mono"><strong>${esc(diff.source || 'GOOD')}</strong> <span class="muted">(v${esc(diff.version)})</span></span>
          </div>
          <div class="p-diff-row">
            <span class="p-diff-label">Characters</span>
            <span class="p-diff-val mono"><strong class="${diff.charChanges.length ? 'text-gold' : ''}">${diff.charChanges.length} changes</strong> <span class="muted">/ ${diff.charactersTotal} total</span></span>
          </div>
          <div class="p-diff-row">
            <span class="p-diff-label">Weapons</span>
            <span class="p-diff-val mono"><strong class="${diff.weaponChanges.length ? 'text-mint' : ''}">${diff.weaponChanges.length} changes</strong> <span class="muted">/ ${diff.weaponsTotal} total</span></span>
          </div>
          <div class="p-diff-row">
            <span class="p-diff-label">Artifacts</span>
            <span class="p-diff-val mono"><strong class="text-accent">${diff.equippedArtifactsCount || 0} equipped</strong> <span class="muted">/ ${diff.artifactsTotal || 0} total</span></span>
          </div>
          <div class="p-diff-row">
            <span class="p-diff-label">Materials</span>
            <span class="p-diff-val mono"><strong class="${diff.matChanges.length ? 'text-mint' : ''}">${diff.matChanges.length} synced</strong> <span class="muted">/ ${diff.materialsTotal} total</span></span>
          </div>
        </div>
        ${
          sampleLines.length
            ? `<div class="p-diff-samples mono">${sampleLines.map((line) => `<div>${esc(line)}</div>`).join('')}</div>`
            : ''
        }
      `;
      commitBtn.disabled = false;
    } catch (err) {
      state.pendingGoodImport = null;
      previewBox.innerHTML = `<div class="text-coral">${esc(err.message)}</div>`;
      commitBtn.disabled = true;
    }
  };

  dropzone?.addEventListener('click', () => fileInput?.click());
  dropzone?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      fileInput?.click();
    }
  });
  dropzone?.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropzone.classList.add('is-dragover');
  });
  dropzone?.addEventListener('dragleave', () => dropzone.classList.remove('is-dragover'));
  dropzone?.addEventListener('drop', async (e) => {
    e.preventDefault();
    dropzone.classList.remove('is-dragover');
    const f = e.dataTransfer?.files?.[0];
    if (f) processRaw(await f.text());
  });
  fileInput?.addEventListener('change', async (e) => {
    const f = e.target.files?.[0];
    if (f) processRaw(await f.text());
  });
  pasteArea?.addEventListener('input', (e) => {
    const val = e.target.value.trim();
    if (!val) {
      state.pendingGoodImport = null;
      previewBox.innerHTML = '';
      commitBtn.disabled = true;
      return;
    }
    processRaw(val);
  });
  openImportWithTextFn = (rawText, sourceFileMeta = null) => {
    const modal = document.getElementById('proto-import-modal');
    if (modal) modal.hidden = false;
    if (pasteArea) pasteArea.value = '';
    processRaw(rawText, sourceFileMeta);
  };

  commitBtn?.addEventListener('click', async () => {
    if (!state.pendingGoodImport || isReadOnly()) return;
    const { raw, diff, sourceFileMeta } = state.pendingGoodImport;
    commitBtn.disabled = true;
    commitBtn.textContent = 'Syncing...';
    try {
      if (!diff.mergedAccount.wallet) diff.mergedAccount.wallet = {};
      diff.mergedAccount.wallet.lastGoodImportAt = new Date().toISOString();
      if (!state.isPreviewDemo) {
        await commitGoodImport(state.sessionUser, raw, diff.mergedAccount);
        await saveAccountSection(state.sessionUser, 'wallet', diff.mergedAccount.wallet);
      }
      if (sourceFileMeta?.fileName && state.sessionUser) {
        setFolderConfig(state.sessionUser, {
          lastSyncedName: sourceFileMeta.fileName,
          lastSyncedMs: Number(sourceFileMeta.lastModified || Date.now()),
          dismissedMs: 0
        });
        const banner = document.getElementById('proto-scan-banner');
        if (banner) banner.hidden = true;
      }
      recordDataStamp('good', diff.source || 'GOOD v3');
      state.ownAccount = diff.mergedAccount;
      document.getElementById('proto-import-modal')._closeModal?.();
      renderActiveView();
      showToast(state.isPreviewDemo ? 'GOOD v3 previewed locally' : 'GOOD v3 imported & synced');
    } catch (err) {
      if (isSessionExpiredError(err)) {
        handleSessionExpired('Your session expired. Please sign in again.');
        return;
      }
      showToast(`Import failed: ${err.message}`, { isError: true });
    } finally {
      commitBtn.disabled = false;
      commitBtn.textContent = 'Confirm & Sync';
    }
  });

  window.addEventListener('focus', () => {
    if (Date.now() - lastFolderCheckMs > 30_000) {
      checkExportFolderBanner({ requestPermission: false, quiet: true });
    }
  });
}

async function bootstrap() {
  try {
    await loadCatalog();
  } catch (err) {
    showToast(`Catalog load warning: ${err.message}`);
  }

  document.getElementById('proto-brand-home')?.addEventListener('click', () => {
    state.inspectedCharKey = null;
    setActiveTab('hud');
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
  });

  document.querySelectorAll('[data-ptab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.inspectedCharKey = null;
      setActiveTab(btn.dataset.ptab);
    });
  });

  document.getElementById('proto-readonly-pill')?.addEventListener('click', () => {
    const sel = document.getElementById('proto-account-select');
    if (sel && state.sessionUser) {
      sel.value = state.sessionUser;
      sel.dispatchEvent(new Event('change'));
    }
  });

  document.getElementById('proto-account-select')?.addEventListener('change', async (e) => {
    const target = e.target.value;
    try {
      if (target === state.sessionUser) {
        state.viewingPartner = false;
        state.partnerAccount = null;
        state.partnerUser = null;
        setReadOnlyViewState(false);
      } else if (state.isPreviewDemo) {
        state.partnerUser = target;
        state.partnerAccount = cloneMockAccount(target);
        state.viewingPartner = true;
        setReadOnlyViewState(true);
      } else {
        const partnerMeta = (state.visibleUsers || []).find((u) => (typeof u === 'string' ? u : u.user) === target);
        const partnerLabel = typeof partnerMeta === 'object' ? partnerMeta?.displayName || target : target;
        showLoadingOverlay(`Loading ${partnerLabel}'s archive (Read-Only)...`);
        try {
          const partnerAcc = await fetchPartnerAccount(target);
          state.partnerUser = target;
          state.partnerAccount = partnerAcc?.account || partnerAcc;
          state.viewingPartner = true;
          setReadOnlyViewState(true);
          showToast(`Viewing ${state.partnerAccount?.displayName || target} (Read-Only)`);
        } finally {
          hideLoadingOverlay();
        }
      }
      state.inspectedCharKey = null;
      updateChrome();
      renderActiveView();
    } catch (err) {
      hideLoadingOverlay();
      if (isSessionExpiredError(err)) {
        handleSessionExpired('Your session expired (6h limit). Please sign in again to switch accounts.');
        return;
      }
      showToast(`Account switch failed: ${err.message}`, { isError: true, duration: 5000 });
      populateAccountSelect();
    }
  });

  document.getElementById('proto-logout')?.addEventListener('click', () => {
    state.isPreviewDemo = false;
    state.sessionUser = null;
    state.ownAccount = null;
    state.partnerAccount = null;
    state.partnerUser = null;
    state.inspectedCharKey = null;
    logoutAccount();
    localStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(SESSION_KEY);
    document.getElementById('proto-shell').hidden = true;
    document.getElementById('proto-login').hidden = false;
  });

  const enterPreviewSession = async (username = 'luna') => {
    const mock = cloneMockAccount(username);
    if (!mock) return;
    state.isPreviewDemo = true;
    await applySession({
      user: username,
      account: mock,
      visibleUsers: Object.keys(MOCK_ACCOUNTS)
    });
  };

  const loginForm = document.getElementById('proto-login-form');
  loginForm?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing) {
      e.preventDefault();
      if (typeof loginForm.requestSubmit === 'function') {
        loginForm.requestSubmit();
      } else {
        loginForm.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
      }
    }
  });
  loginForm?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const user = document.getElementById('proto-username').value.trim();
    const pass = document.getElementById('proto-password').value;
    const errEl = document.getElementById('proto-login-error');
    const submitBtn = document.getElementById('proto-login-submit');
    if (errEl) errEl.textContent = '';
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = 'Signing in...';
    }
    try {
      state.isPreviewDemo = false;
      const res = await loginAccount(user, pass);
      const userKey = res.account?.user || res.user || user;
      localStorage.setItem(SESSION_KEY, JSON.stringify({ user: userKey }));
      sessionStorage.setItem(SESSION_KEY, JSON.stringify({ user: userKey }));
      await applySession(res);
    } catch (err) {
      if (errEl) errEl.textContent = err.message;
    } finally {
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Sign In';
      }
    }
  });

  setupQuickJump();
  setupModals();

  // Check for ?invite=<token> registration link before normal session restore
  const params = new URLSearchParams(window.location.search);
  const inviteToken = (params.get('invite') || '').trim();
  if (inviteToken) {
    const stripInvite = () => {
      const url = new URL(window.location.href);
      if (url.searchParams.has('invite')) {
        url.searchParams.delete('invite');
        window.history.replaceState({}, '', url.pathname + url.search + url.hash);
      }
    };
    try {
      const check = await validateInviteToken(inviteToken);
      if (!check?.ok) throw new Error(check?.error || 'Invite link is invalid or expired.');
      const modal = document.getElementById('proto-register-modal');
      const form = document.getElementById('proto-register-form');
      const userInp = document.getElementById('proto-reg-username');
      const dispInp = document.getElementById('proto-reg-display-name');
      const passInp = document.getElementById('proto-reg-password');
      const confInp = document.getElementById('proto-reg-confirm-password');
      const hintEl = document.getElementById('proto-reg-username-hint');
      const errEl = document.getElementById('proto-register-error');
      const submitBtn = document.getElementById('proto-reg-submit');
      const closeBtn = document.getElementById('proto-close-register');
      const USERNAME_RE = /^[a-z0-9_]{3,20}$/;

      if (modal && form) {
        document.getElementById('proto-login').hidden = false;
        modal.hidden = false;
        const closeReg = () => {
          modal.hidden = true;
          stripInvite();
        };
        closeBtn?.addEventListener('click', closeReg);
        userInp?.addEventListener('input', () => {
          const val = userInp.value.trim().toLowerCase();
          if (!hintEl) return;
          if (!val) {
            hintEl.textContent = '3–20 chars: lowercase letters, numbers, or underscores';
            hintEl.style.color = '';
          } else if (USERNAME_RE.test(val)) {
            hintEl.textContent = `Valid username: ${val}`;
            hintEl.style.color = 'var(--p-mint, #34D399)';
          } else {
            hintEl.textContent = 'Use 3–20 lowercase letters, numbers, or _ only';
            hintEl.style.color = 'var(--p-coral, #F87171)';
          }
        });
        form.addEventListener('submit', async (ev) => {
          ev.preventDefault();
          if (errEl) errEl.textContent = '';
          const username = (userInp?.value || '').trim().toLowerCase();
          const displayName = (dispInp?.value || '').trim();
          const password = passInp?.value || '';
          const confirmPassword = confInp?.value || '';
          if (!USERNAME_RE.test(username)) {
            if (errEl) errEl.textContent = 'Username must be 3–20 lowercase letters, numbers, or underscores.';
            return;
          }
          if (!displayName) {
            if (errEl) errEl.textContent = 'Display Name is required.';
            return;
          }
          if (password.length < 6) {
            if (errEl) errEl.textContent = 'Password must be at least 6 characters.';
            return;
          }
          if (password !== confirmPassword) {
            if (errEl) errEl.textContent = 'Passwords do not match.';
            return;
          }
          if (submitBtn) {
            submitBtn.disabled = true;
            submitBtn.textContent = 'Creating Account...';
          }
          try {
            const res = await registerWithInvite({ token: inviteToken, username, displayName, password, confirmPassword });
            const userKey = res.account?.user || res.user || username;
            localStorage.setItem(SESSION_KEY, JSON.stringify({ user: userKey }));
            sessionStorage.setItem(SESSION_KEY, JSON.stringify({ user: userKey }));
            modal.hidden = true;
            stripInvite();
            await applySession(res);
            showToast(`Welcome to AaruDB, ${displayName}!`);
          } catch (regErr) {
            if (errEl) errEl.textContent = regErr?.message || 'Registration failed.';
          } finally {
            if (submitBtn) {
              submitBtn.disabled = false;
              submitBtn.textContent = 'Create Account';
            }
          }
        });
        return;
      }
    } catch (err) {
      stripInvite();
      const loginErr = document.getElementById('proto-login-error');
      if (loginErr) loginErr.textContent = err?.message || 'Invite link is invalid or expired.';
      showToast(err?.message || 'Invite link is invalid or expired.', { isError: true });
    }
  }

  // Restore real session first; only fall back to ?preview=1 demo if not signed in
  try {
    const saved = localStorage.getItem(SESSION_KEY) || sessionStorage.getItem(SESSION_KEY);
    if (saved) {
      const { user } = JSON.parse(saved);
      if (user) {
        const cached = getCachedAccountSession(user);
        if (cached) {
          await applySession(cached);
          if (!isOfflineMode()) {
            const swrFetchStartedAt = Date.now();
            restoreAccountSession(user)
              .then((fresh) => {
                if (state.sessionUser === user && fresh?.account) {
                  if ((walletSavePending > 0 || lastLocalWalletEditMs >= swrFetchStartedAt) && state.ownAccount?.wallet) {
                    fresh.account.wallet = { ...state.ownAccount.wallet };
                    if (state.ownAccount.inventory?.Mora) {
                      fresh.account.inventory = { ...(fresh.account.inventory || {}), Mora: state.ownAccount.inventory.Mora };
                    }
                  }
                  applySession(fresh);
                }
              })
              .catch((err) => {
                if (isSessionExpiredError(err)) {
                  handleSessionExpired('Your session expired. Please sign in again.');
                }
              });
          }
          return;
        }
        const fresh = await restoreAccountSession(user);
        await applySession(fresh);
        return;
      }
    }
  } catch {
    localStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(SESSION_KEY);
  }

  if (params.get('preview') === '1') {
    await enterPreviewSession('luna');
    return;
  }

  document.getElementById('proto-login').hidden = false;
}

bootstrap();
