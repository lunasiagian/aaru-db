import { renderAssetIcon, renderGachaSplash } from './assets.js?v=20261127p120';
import {
  getAllCharacterKeys,
  getAllWeaponKeys,
  getArtifactIcon,
  getCharacterKit,
  getCharacterMeta,
  getDomainScheduleForDay,
  getWeaponMeta,
  getWeaponStats,
  getWeaponsIndex,
  normalizeAssetKey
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
} from './calculations.js?v=20261128p127';
import { computeCharacterCombatStats } from './build-science.js?v=20261127p114';

function getMobileArmoryMode() {
  try {
    return localStorage.getItem('aaru_mobile_armory_mode') || 'list';
  } catch {
    return 'list';
  }
}

function setMobileArmoryMode(mode) {
  try {
    localStorage.setItem('aaru_mobile_armory_mode', mode);
  } catch {
    // ignore storage errors
  }
}

/* ---------- 1. Mobile Today (Compact Cinematic Ticket + 3-Col Strip) ---------- */
function renderMobileToday(container, account, ctx) {
  const { state, esc, formatCompact, setActiveTab } = ctx;
  const patchCal = getPatchCalendarInfo(state.serverId || 'NA');
  const queue = sortAndLabelPrefarmQueue(account.prefarmQueue || []);
  const waterfall = calculateWaterfallPrefarm(queue, account.inventory || {}, account.wallet || null);
  const sharedPool = calculatePrioritySharedPool(queue, account.inventory || {}, account.wallet || null, patchCal.inGameDay);
  const twoPass = calculateTwoPassMilestonePlan(queue, account.inventory || {}, account.wallet || null, state.serverId || 'NA');
  const moraStrategy = calcMoraStrategy(account, sharedPool, twoPass, patchCal);
  const spares = calcSpareReserves(account, sharedPool);
  const wishProj = calcWishGoalProjection(account.wallet || {}, patchCal);

  const targets = waterfall.map((w) => {
    const tel = calcTargetTelemetry(w.id, sharedPool, patchCal.inGameDay);
    const pct = calcTargetReadinessPct(w.rows);
    const ms = twoPass.byId.get(w.id) || null;
    return { ...w, tel, pct, ms };
  });

  const leadTarget = targets.find((t) => !t.isWeaponOnly) || targets[0] || null;
  const leadMeta = leadTarget && !leadTarget.isWeaponOnly ? getCharacterMeta(leadTarget.characterKey) : null;
  const leadEl = leadMeta ? String(leadMeta.element || '').toLowerCase() : '';

  const openDomains = getDomainScheduleForDay(patchCal.inGameDay);
  const enrichedDomains = openDomains
    .map((dom) => {
      const rewardSet = new Set((dom.rewards || []).map((r) => normalizeAssetKey(r.name)));
      const matches = targets
        .filter((t) => {
          if (t.isWeaponOnly) return false;
          const cm = getCharacterMeta(t.characterKey);
          return cm?.talentBook && rewardSet.has(normalizeAssetKey(cm.talentBook));
        })
        .map((t) => ({ badge: t.tierLabel, name: getCharacterMeta(t.characterKey).name }));
      return { ...dom, matches };
    })
    .sort((a, b) => b.matches.length - a.matches.length);

  const priorityDoms = enrichedDomains.filter((d) => d.matches.length > 0);
  const otherDoms = enrichedDomains.filter((d) => d.matches.length === 0);

  const renderDomRow = (dom) => `
    <div class="p-row p-dom-row ${dom.matches.length ? 'is-priority-dom' : ''}" style="padding:8px 0;">
      <div class="p-dom-main">
        <div class="p-row-title" style="font-size:13.5px;">${esc(dom.name)}</div>
        <div class="p-dom-rewards">${(dom.rewards || [])
          .map((r) => `<span class="p-dom-reward-chip">${renderAssetIcon('materials', r.key, r.name, 'icon-xs')}<span>${esc(r.name)}</span></span>`)
          .join('')}</div>
        ${
          dom.matches.length
            ? `<div class="p-dom-matches">${dom.matches.map((m) => `<span class="p-badge p-badge-mint">${esc(m.badge)} ${esc(m.name)}</span>`).join('')}</div>`
            : ''
        }
      </div>
      <span class="p-badge">${esc(dom.domainType)}</span>
    </div>`;

  const spareMora = Number(spares.spareMora ?? 0);
  const spareWit = Number(spares.spareWit ?? 0);

  container.innerHTML = `
    <div class="m-stack">
      <section class="m-hero-ticket" ${leadEl ? `data-el="${esc(leadEl)}"` : ''} aria-label="Patch Countdown">
        <div class="m-hero-art-band">
          ${
            leadTarget && !leadTarget.isWeaponOnly
              ? `<div class="m-hero-art-bg" aria-hidden="true">${renderGachaSplash(leadTarget.characterKey, '')}</div>`
              : ''
          }
          <div class="m-hero-top-row">
            <span class="p-badge p-hero-pill-date mono">${esc(patchCal.shortDate)} · DAY ${patchCal.dayInPatch}/42</span>
            ${
              patchCal.isAllDomainsOpenSurge
                ? `<span class="p-badge p-hero-pill-open mono">ALL OPEN · ${patchCal.surgeDaysRemaining}D</span>`
                : ''
            }
          </div>
          <div class="m-hero-lockup">
            <h2 class="m-hero-title">${esc(patchCal.nextLabel)}</h2>
            ${patchCal.nextBannerNote ? `<div class="m-hero-cast mono">${esc(patchCal.nextBannerNote).toUpperCase()}</div>` : ''}
          </div>
        </div>
        <div class="m-hero-stub mono">
          <span class="m-hero-countdown">${esc(patchCal.countdownToNextText)}</span>
          <span class="m-hero-resin">${renderAssetIcon('materials', 'OriginalResin', 'Resin', 'icon-xs')} ~${patchCal.naturalResinToNext.toLocaleString()}</span>
        </div>
      </section>

      <section class="m-res-bar" aria-label="Account Reserves">
        <div class="m-res-cell">
          <span class="m-res-lbl mono">SPARE MORA</span>
          <span class="m-res-val mono ${spareMora >= 0 ? 'text-mint' : 'text-coral'}">${spareMora >= 0 ? '+' : ''}${formatCompact(spareMora)}</span>
          <span class="m-res-sub mono">${esc(moraStrategy.badgeText)}</span>
        </div>
        <div class="m-res-cell">
          <span class="m-res-lbl mono">HERO'S WIT</span>
          <span class="m-res-val mono ${spareWit >= 0 ? 'text-mint' : 'text-coral'}">${spareWit >= 0 ? '+' : ''}${Math.round(spareWit)}</span>
          <span class="m-res-sub mono">Queue surplus</span>
        </div>
        <div class="m-res-cell">
          <span class="m-res-lbl mono">WISH STASH</span>
          <span class="m-res-val mono text-gold">${wishProj.currentPulls} Pulls</span>
          <span class="m-res-sub mono">${wishProj.projectedPulls} by ${esc(patchCal.nextPhaseDateShort)}</span>
        </div>
      </section>

      ${
        twoPass.pivotHeadline
          ? `<section class="m-card">
               <div class="m-section-head">
                 <h3 class="m-section-title">${esc(twoPass.pivotHeadline)}</h3>
               </div>
               <p style="margin:6px 0 0;font-size:12.5px;line-height:1.45;color:#D2DDF0;">${esc(twoPass.pivotDetail)}</p>
               ${
                 twoPass.surgeWarning
                   ? `<p class="p-surge-warn" style="margin:8px 0 0;font-size:12px;">${esc(twoPass.surgeWarning)}</p>`
                   : ''
               }
             </section>`
          : ''
      }

      ${
        targets.length
          ? `<section>
               <div class="m-section-head">
                 <h3 class="m-section-title">Build Queue</h3>
                 <button type="button" class="p-btn p-btn-ghost p-btn-xs mono" data-m-goto="prefarm">Edit Queue →</button>
               </div>
               <div class="m-queue-strip">
                 ${targets
                   .map((t) => {
                     const isWep = Boolean(t.isWeaponOnly);
                     const name = isWep ? getWeaponMeta(t.weaponKey).name : getCharacterMeta(t.characterKey).name;
                     const funcPct = t.ms?.funcPct ?? t.pct;
                     return `
                       <button type="button" class="m-queue-pill" data-m-goto="prefarm">
                         ${isWep ? renderAssetIcon('weapons', t.weaponKey, name, 'icon-sm') : renderAssetIcon('characters', t.characterKey, name, 'icon-sm')}
                         <div style="min-width:0;flex:1;">
                           <div style="font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(name)}</div>
                           <div class="mono" style="font-size:11px;color:${funcPct >= 100 ? 'var(--p-mint)' : 'var(--p-gold)'};">${esc(t.tierLabel)} · ${funcPct >= 100 ? `Day-1 ✓ (${t.pct}%)` : `Lv.80 ${funcPct}%`}</div>
                         </div>
                       </button>`;
                   })
                   .join('')}
               </div>
             </section>`
          : ''
      }

      <section class="m-card">
        <div class="m-section-head">
          <h3 class="m-section-title">Open Domains · ${esc(patchCal.shortDate)}</h3>
          <span class="p-badge mono ${patchCal.isAllDomainsOpenSurge ? 'p-badge-mint' : ''}">${priorityDoms.length} Queued</span>
        </div>
        <div>
          ${priorityDoms.length ? priorityDoms.map(renderDomRow).join('') : otherDoms.slice(0, 4).map(renderDomRow).join('')}
          ${
            priorityDoms.length && otherDoms.length
              ? `<details class="p-dom-collapse">
                   <summary class="p-dom-toggle mono">Show all ${otherDoms.length} other open domains ▾</summary>
                   <div class="p-dom-collapse-body">${otherDoms.map(renderDomRow).join('')}</div>
                 </details>`
              : ''
          }
        </div>
      </section>
    </div>
  `;

  container.querySelectorAll('[data-m-goto]').forEach((btn) => {
    btn.addEventListener('click', () => setActiveTab(btn.dataset.mGoto));
  });
}

/* ---------- 2. Mobile Prefarm (2x2 Steppers, Inline Weapon Pairing) ---------- */
function renderMobilePrefarm(container, account, ctx) {
  const { state, esc, readOnly, commitQueue, showToast, setActiveTab, renderActiveView } = ctx;
  const patchCal = getPatchCalendarInfo(state.serverId || 'NA');
  const queue = sortAndLabelPrefarmQueue(account.prefarmQueue || []);
  const waterfall = calculateWaterfallPrefarm(queue, account.inventory || {}, account.wallet || null);
  const sharedPool = calculatePrioritySharedPool(queue, account.inventory || {}, account.wallet || null, patchCal.inGameDay);
  const twoPass = calculateTwoPassMilestonePlan(queue, account.inventory || {}, account.wallet || null, state.serverId || 'NA');
  const resinSummary = calcResinAllocationSummary(sharedPool);
  const moraStrategy = calcMoraStrategy(account, sharedPool, twoPass, patchCal);

  const resinDelta = patchCal.naturalResinToNext - resinSummary.totalResin;
  const resinPct = Math.min(100, (resinSummary.totalResin / Math.max(patchCal.naturalResinToNext || 180, resinSummary.totalResin || 180)) * 100);
  const orePool = sharedPool.find((i) => i.key === 'MysticEnhancementOre');
  const solventBag = Number(account.inventory?.DreamSolvent?.count ?? 0);

  const allCharKeys = getAllCharacterKeys().sort((a, b) => getCharacterMeta(a).name.localeCompare(getCharacterMeta(b).name));
  const allWeaponMetaSorted = getAllWeaponKeys()
    .map((wk) => {
      const wm = getWeaponMeta(wk);
      return { key: wk, name: wm.name, rarity: wm.rarity || 4 };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  container.innerHTML = `
    <div class="m-stack">
      <section class="m-card">
        <div class="m-pf-top-row">
          <span class="p-stamp mono ${resinDelta >= 0 ? 'p-stamp-mint' : 'p-stamp-coral'}">${resinDelta >= 0 ? `+${resinDelta.toLocaleString()} SURPLUS` : `${resinDelta.toLocaleString()} SHORT`}</span>
          ${
            !readOnly
              ? `<button type="button" class="p-btn p-btn-primary p-btn-sm" id="m-pf-toggle-add">${state.prefarmAddOpen ? 'Close' : '+ Add Target'}</button>`
              : ''
          }
        </div>

        <div style="margin-top:10px;">
          <div style="display:flex;justify-content:space-between;font-size:11px;margin-bottom:4px;" class="mono">
            <span class="muted">RESIN DISPATCH</span>
            <span><strong>${resinSummary.totalResin.toLocaleString()}</strong> / ~${patchCal.naturalResinToNext.toLocaleString()}</span>
          </div>
          <div class="m-pf-bar ${resinDelta < 0 ? 'is-short' : ''}">
            <div class="m-pf-bar-fill" style="width:${resinPct.toFixed(1)}%;"></div>
          </div>
          <div class="m-pf-cats mono">
            ${resinSummary.buckets.map((b) => `<div><span class="muted">${esc(b.label)}:</span> <strong>${b.resin.toLocaleString()}</strong></div>`).join('')}
          </div>
          <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px;">
            <span class="p-badge mono">${esc(moraStrategy.badgeText)}</span>
            ${orePool ? `<span class="p-badge mono ${orePool.deficit > 0 ? 'p-badge-coral' : 'p-badge-mint'}">${orePool.deficit > 0 ? `-${orePool.deficit} Ore` : 'Ore ✓'}</span>` : ''}
            <span class="p-badge mono ${solventBag < 5 ? 'p-badge-amber' : ''}">${solventBag} Solvent</span>
          </div>
        </div>

        ${
          !readOnly && state.prefarmAddOpen
            ? `<form id="m-pf-add-form" class="m-stack" style="margin-top:12px;padding-top:12px;border-top:1px dashed rgba(212,175,55,0.32);">
                 <label class="proto-field">
                   <span>Character</span>
                   <select name="characterKey" class="proto-select">
                     <option value="__WEAPON_ONLY__">— Standalone Weapon Only —</option>
                     ${allCharKeys.map((k) => `<option value="${esc(k)}">${esc(getCharacterMeta(k).name)}</option>`).join('')}
                   </select>
                 </label>
                 <label class="proto-field">
                   <span>Paired / Target Weapon (1→90)</span>
                   <select name="weaponKey" class="proto-select">
                     <option value="">— None —</option>
                     ${allWeaponMetaSorted.map((wm) => `<option value="${esc(wm.key)}">${esc(wm.name)} (${wm.rarity}★)</option>`).join('')}
                   </select>
                 </label>
                 <button type="submit" class="p-btn p-btn-primary">Add to Queue</button>
               </form>`
            : ''
        }
      </section>

      ${waterfall
        .map((t, idx) => {
          const isWep = Boolean(t.isWeaponOnly);
          const cm = !isWep ? getCharacterMeta(t.characterKey) : null;
          const wm = t.weaponKey ? getWeaponMeta(t.weaponKey) : null;
          const title = isWep ? (wm?.name || t.weaponKey) : (cm?.name || t.characterKey);
          const pct = calcTargetReadinessPct(t.rows);
          const ms = twoPass.byId.get(t.id) || null;
          const funcPct = ms?.funcPct ?? pct;
          const tLv = Number(t.targetLevel || 90);
          const tA = Number(t.targetTalent?.auto || 1);
          const tE = Number(t.targetTalent?.skill || 1);
          const tQ = Number(t.targetTalent?.burst || 1);
          const missingRows = (t.rows || []).filter((r) => r.deficit > 0 && r.key !== 'Mora' && r.key !== 'HerosWit').slice(0, 8);
          return `
            <article class="m-card" data-el="${esc((cm?.element || '').toLowerCase())}">
              <div class="m-pf-top-row" style="padding-bottom:8px;border-bottom:1px solid rgba(212,175,55,0.22);">
                <div style="display:flex;align-items:center;gap:8px;min-width:0;">
                  ${isWep ? renderAssetIcon('weapons', t.weaponKey, title, 'icon-sm') : renderAssetIcon('characters', t.characterKey, title, 'icon-sm')}
                  <div style="min-width:0;">
                    <div class="mono text-gold" style="font-size:10.5px;">REQ № ${String(idx + 1).padStart(2, '0')} · ${esc(t.tierLabel)}</div>
                    <strong style="font-size:14.5px;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(title)}</strong>
                  </div>
                </div>
                ${
                  !readOnly
                    ? `<div style="display:flex;gap:4px;flex-shrink:0;">
                         <button type="button" class="p-btn p-btn-outline p-btn-xs" data-m-pf-move="up" data-m-pf-id="${esc(t.id)}" ${idx === 0 ? 'disabled' : ''}>↑</button>
                         <button type="button" class="p-btn p-btn-outline p-btn-xs" data-m-pf-move="down" data-m-pf-id="${esc(t.id)}" ${idx === waterfall.length - 1 ? 'disabled' : ''}>↓</button>
                         <button type="button" class="p-btn p-btn-outline p-btn-xs text-coral" data-m-pf-del="${esc(t.id)}">×</button>
                       </div>`
                    : ''
                }
              </div>

              ${
                !isWep
                  ? `<div class="m-step-grid">
                       ${[
                         ['level', 'Lv', tLv, 10],
                         ['auto', 'A', tA, 1],
                         ['skill', 'E', tE, 1],
                         ['burst', 'Q', tQ, 1]
                       ]
                         .map(
                           ([field, lbl, val, delta]) => `
                         <div class="m-step-box mono">
                           <span class="muted">${lbl}</span>
                           <div style="display:flex;align-items:center;gap:6px;">
                             ${!readOnly ? `<button type="button" class="m-step-btn" data-m-step="${field}" data-m-dir="${-delta}" data-m-id="${esc(t.id)}">−</button>` : ''}
                             <strong style="min-width:20px;text-align:center;">${val}</strong>
                             ${!readOnly ? `<button type="button" class="m-step-btn" data-m-step="${field}" data-m-dir="${delta}" data-m-id="${esc(t.id)}">+</button>` : ''}
                           </div>
                         </div>`
                         )
                         .join('')}
                     </div>`
                  : ''
              }

              ${
                !readOnly && !isWep
                  ? `<div style="margin-top:8px;">
                       <select class="proto-select" style="width:100%;font-size:12px;" data-m-pf-wep="${esc(t.id)}" aria-label="Paired Target Weapon">
                         <option value="">+ Pair Signature Weapon (1→90)</option>
                         ${allWeaponMetaSorted.map((wOpt) => `<option value="${esc(wOpt.key)}" ${t.weaponKey === wOpt.key ? 'selected' : ''}>⚔ ${esc(wOpt.name)} (${wOpt.rarity}★)</option>`).join('')}
                       </select>
                     </div>`
                  : ''
              }

              <div style="margin-top:10px;">
                <div style="display:flex;justify-content:space-between;font-size:11px;margin-bottom:4px;" class="mono">
                  <span class="${funcPct >= 100 ? 'text-mint' : 'text-gold'}">${funcPct >= 100 ? 'PLAYABLE DAY 1 ✓' : `LV.80 · ${funcPct}%`}</span>
                  <span class="muted">FULL ${pct}%</span>
                </div>
                <div class="m-pf-bar"><div class="m-pf-bar-fill" style="width:${pct}%;"></div></div>
              </div>

              ${
                missingRows.length
                  ? `<div class="m-mat-grid">
                       ${missingRows
                         .map(
                           (r) => `
                         <button type="button" class="p-pf-mat-chip" data-m-jump-mat="${esc(r.name)}">
                           ${renderAssetIcon('materials', r.key, r.name, 'icon-xs')}
                           <span class="p-pf-mat-name">${esc(r.key === 'UnreleasedWeeklyBoss73' ? '7.3 Weekly (TBD)' : r.name)}</span>
                           <span class="mono text-coral">-${r.deficit.toLocaleString()}</span>
                         </button>`
                         )
                         .join('')}
                     </div>`
                  : ''
              }
            </article>`;
        })
        .join('')}
    </div>
  `;

  document.getElementById('m-pf-toggle-add')?.addEventListener('click', () => {
    state.prefarmAddOpen = !state.prefarmAddOpen;
    renderActiveView();
  });

  document.getElementById('m-pf-add-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    if (readOnly) return;
    const fd = new FormData(e.target);
    const ck = String(fd.get('characterKey') || '');
    const wk = String(fd.get('weaponKey') || '');
    const isWeaponOnly = ck === '__WEAPON_ONLY__';
    if (isWeaponOnly && !wk) {
      showToast('Pick a weapon for standalone tracking.');
      return;
    }
    const existingChar = !isWeaponOnly ? (account.characters || []).find((c) => c.key === ck) : null;
    const newItem = {
      id: `pf_${isWeaponOnly ? wk : ck}_${Date.now()}`,
      isWeaponOnly,
      characterKey: isWeaponOnly ? '' : ck,
      tier: (account.prefarmQueue || []).length + 1,
      currentLevel: isWeaponOnly ? 1 : existingChar?.level || 1,
      targetLevel: isWeaponOnly ? 1 : 90,
      currentTalent: existingChar?.talent || { auto: 1, skill: 1, burst: 1 },
      targetTalent: isWeaponOnly ? { auto: 1, skill: 1, burst: 1 } : { auto: 6, skill: 9, burst: 9 },
      weaponKey: wk || existingChar?.equippedWeapon?.key || '',
      weaponCurrentLevel: 1,
      weaponTargetLevel: 90
    };
    state.prefarmAddOpen = false;
    commitQueue([...(account.prefarmQueue || []), newItem]);
  });

  container.querySelectorAll('[data-m-step]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.mId;
      const field = btn.dataset.mStep;
      const dir = Number(btn.dataset.mDir) || 0;
      const next = (account.prefarmQueue || []).map((item) => {
        if (item.id !== id) return item;
        if (field === 'level') {
          const v = Math.max(1, Math.min(90, (Number(item.targetLevel) || 90) + dir));
          return { ...item, targetLevel: v };
        }
        const curT = { auto: 6, skill: 9, burst: 9, ...(item.targetTalent || {}) };
        curT[field] = Math.max(1, Math.min(10, (Number(curT[field]) || 1) + dir));
        return { ...item, targetTalent: curT };
      });
      commitQueue(next);
    });
  });

  container.querySelectorAll('[data-m-pf-wep]').forEach((sel) => {
    sel.addEventListener('change', () => {
      const id = sel.dataset.mPfWep;
      const wk = sel.value || '';
      const next = (account.prefarmQueue || []).map((item) =>
        item.id === id ? { ...item, weaponKey: wk, weaponCurrentLevel: 1, weaponTargetLevel: 90 } : item
      );
      commitQueue(next);
      showToast(wk ? `Paired ${getWeaponMeta(wk).name}` : 'Cleared paired weapon');
    });
  });

  container.querySelectorAll('[data-m-pf-move]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.mPfId;
      const dir = btn.dataset.mPfMove;
      const list = [...(account.prefarmQueue || [])];
      const idx = list.findIndex((x) => x.id === id);
      const swap = dir === 'up' ? idx - 1 : idx + 1;
      if (idx < 0 || swap < 0 || swap >= list.length) return;
      [list[idx], list[swap]] = [list[swap], list[idx]];
      commitQueue(list);
    });
  });

  container.querySelectorAll('[data-m-pf-del]').forEach((btn) => {
    btn.addEventListener('click', () => {
      commitQueue((account.prefarmQueue || []).filter((x) => x.id !== btn.dataset.mPfDel));
    });
  });

  container.querySelectorAll('[data-m-jump-mat]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.vaultSearch = btn.dataset.mJumpMat;
      state.vaultCategory = 'All';
      setActiveTab('vault');
    });
  });
}

/* ---------- 3. Mobile Characters & 1-Col Vertical Dossier ---------- */
function renderMobileRoster(container, account, ctx) {
  const { state, esc, formatShortStatKey, splitPascalSet, openWeaponInspector, debounce, renderActiveView } = ctx;
  const ownedChars = account.characters || [];
  const ownedMap = new Map(ownedChars.map((c) => [c.key, c]));

  if (state.inspectedCharKey) {
    const key = state.inspectedCharKey;
    const owned = ownedMap.get(key) || null;
    const meta = getCharacterMeta(key);
    const elAttr = String(meta.element || '').toLowerCase();
    const eqWep = owned ? (account.weapons || []).find((w) => w.location === key) || owned.equippedWeapon || null : null;
    const acctArts = owned ? (account.artifacts || []).filter((a) => a.location === key) : [];
    const eqArts = acctArts.length ? acctArts : (owned?.equippedArtifacts || []);
    const wepMeta = eqWep ? getWeaponMeta(eqWep.key) : null;
    const kitData = getCharacterKit(key);
    const wepStats = eqWep ? getWeaponStats(eqWep.key) : null;
    const combat = owned ? computeCharacterCombatStats(owned, eqWep, eqArts, kitData, wepStats) : null;
    const setCounts = {};
    eqArts.forEach((a) => {
      if (a.setKey) setCounts[a.setKey] = (setCounts[a.setKey] || 0) + 1;
    });
    const activeSets = Object.entries(setCounts)
      .filter(([, cnt]) => cnt >= 2)
      .map(([sk, cnt]) => `${cnt >= 4 ? '4pc' : '2pc'} ${splitPascalSet(sk)}`)
      .join(' · ');

    syncIosDetailNav(
      {
        backLabel: 'Characters',
        title: meta.name,
        metaText: owned ? `LV.${owned.level || 1} · C${owned.constellation || 0}` : 'UNOWNED',
        onBack: () => {
          state.inspectedCharKey = null;
          renderActiveView();
        }
      },
      esc
    );

    container.innerHTML = `
      <div class="m-stack">
        <section class="m-dossier-head" data-el="${esc(elAttr)}">
          <div style="display:flex;align-items:center;gap:12px;">
            ${renderAssetIcon('characters', key, meta.name, 'icon-lg')}
            <div style="min-width:0;flex:1;">
              <h1 class="m-dossier-title">${esc(meta.name).toUpperCase()}</h1>
              <div class="mono muted" style="font-size:11.5px;margin-top:2px;">${esc(meta.element || '')} · ${esc(meta.weaponType || '')} · ${meta.rarity || 5}★</div>
              ${activeSets ? `<div style="font-size:11.5px;color:#D2DDF0;margin-top:4px;line-height:1.3;">${esc(activeSets)}</div>` : ''}
            </div>
          </div>
          <div class="p-const-strip" style="margin-top:10px;">
            ${[1, 2, 3, 4, 5, 6]
              .map((n) => `<span class="p-const-pip mono ${(owned?.constellation || 0) >= n ? 'is-on' : ''}">C${n}</span>`)
              .join('')}
          </div>
        </section>

        ${
          combat
            ? `<section class="m-stat-grid-2 mono">
                 <div class="m-stat-box"><span class="muted">HP</span><strong>${Math.round(combat.maxHp || 0).toLocaleString()}</strong></div>
                 <div class="m-stat-box"><span class="muted">ATK</span><strong>${Math.round(combat.totalAtk || 0).toLocaleString()}</strong></div>
                 <div class="m-stat-box"><span class="muted">EM</span><strong>${Math.round(combat.em || 0).toLocaleString()}</strong></div>
                 <div class="m-stat-box"><span class="muted">ER%</span><strong>${(combat.er || 100).toFixed(1)}%</strong></div>
                 <div class="m-stat-box"><span class="muted">CRIT</span><strong>${(combat.critRate || 5).toFixed(1)}% / ${(combat.critDmg || 50).toFixed(1)}%</strong></div>
                 <div class="m-stat-box"><span class="muted">${esc(meta.element || 'DMG')}</span><strong>${(combat.dmgBonus || 0).toFixed(1)}%</strong></div>
               </section>`
            : ''
        }

        ${
          eqWep && wepMeta
            ? `<button type="button" class="m-card" id="m-dossier-wep" style="display:flex;align-items:center;justify-content:space-between;gap:10px;text-align:left;width:100%;cursor:pointer;">
                 <div style="display:flex;align-items:center;gap:10px;min-width:0;">
                   ${renderAssetIcon('weapons', eqWep.key, wepMeta.name, 'icon-sm')}
                   <div style="min-width:0;">
                     <div style="font-size:13.5px;font-weight:600;color:#F4F7FD;">${esc(wepMeta.name)}</div>
                     <div class="mono muted" style="font-size:11.5px;">Lv.${eqWep.level || 1} · R${eqWep.refinement || 1}</div>
                   </div>
                 </div>
                 <span class="p-badge mono">Inspect →</span>
               </button>`
            : ''
        }

        <section class="m-art-row" aria-label="Equipped Artifacts">
          ${['flower', 'plume', 'sands', 'goblet', 'circlet']
            .map((slot) => {
              const art = eqArts.find((a) => a.slotKey === slot);
              if (!art) return `<div class="m-art-tile muted">${slot.slice(0, 3)}</div>`;
              const icon = getArtifactIcon(art.setKey, art.slotKey);
              return `
                <div class="m-art-tile">
                  ${icon ? `<img src="${icon}" alt="${esc(slot)}" />` : ''}
                  <span class="mono text-gold">+${art.level ?? 20}</span>
                  <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%;">${esc(formatShortStatKey(art.mainStatKey))}</span>
                </div>`;
            })
            .join('')}
        </section>
      </div>
    `;

    document.getElementById('m-dossier-back')?.addEventListener('click', () => {
      state.inspectedCharKey = null;
      renderActiveView();
    });
    document.getElementById('m-dossier-wep')?.addEventListener('click', () => {
      if (eqWep) openWeaponInspector({ ...eqWep, owned: true });
    });
    return;
  }

  const allKeys = [...new Set([...ownedChars.map((c) => c.key), ...getAllCharacterKeys()])];
  const list = allKeys
    .map((k) => {
      const ow = ownedMap.get(k) || null;
      const meta = getCharacterMeta(k);
      return { key: k, owned: Boolean(ow), level: ow?.level || 0, constellation: ow?.constellation || 0, talent: ow?.talent || null, meta };
    })
    .filter((c) => {
      if (state.rosterOwnership === 'owned') return c.owned;
      if (state.rosterOwnership === 'unowned') return !c.owned;
      return true;
    })
    .filter((c) => {
      if (state.rosterRarity === '5★' && Number(c.meta.rarity) !== 5) return false;
      if (state.rosterRarity === '4★' && Number(c.meta.rarity) !== 4) return false;
      const q = (state.rosterSearch || '').trim().toLowerCase();
      return !q || c.meta.name.toLowerCase().includes(q);
    })
    .sort((a, b) => Number(b.owned) - Number(a.owned) || b.level - a.level || a.meta.name.localeCompare(b.meta.name));

  container.innerHTML = `
    <div class="m-stack">
      <div class="m-segmented" role="group" aria-label="Character ownership">
        ${['owned', 'all', 'unowned']
          .map((o) => `<button type="button" class="m-seg-btn mono ${state.rosterOwnership === o ? 'active' : ''}" data-m-rown="${o}" aria-pressed="${state.rosterOwnership === o}">${o === 'owned' ? 'Owned' : o === 'all' ? 'All' : 'Unowned'}</button>`)
          .join('')}
      </div>
      <div style="display:flex;align-items:center;gap:8px;">
        <input type="search" id="m-roster-search" class="m-ios-search" style="flex:1;min-width:0;" aria-label="Search characters" placeholder="Search characters..." value="${esc(state.rosterSearch || '')}" />
        <div class="m-segmented" role="group" aria-label="Character rarity" style="flex-shrink:0;">
          ${['All', '5★', '4★']
            .map((r) => `<button type="button" class="m-seg-btn mono ${state.rosterRarity === r ? 'active' : ''}" data-m-rrar="${r}" aria-pressed="${state.rosterRarity === r}">${r}</button>`)
            .join('')}
        </div>
      </div>
      <div class="m-char-grid">
        ${list
          .map((c) => {
            const isStorage = c.owned && c.level <= 40;
            const elAttr = String(c.meta.element || '').toLowerCase();
            return `
              <button type="button" class="m-char-card ${isStorage ? 'is-storage' : ''}" data-el="${esc(elAttr)}" data-m-open-char="${esc(c.key)}">
                ${renderAssetIcon('characters', c.key, c.meta.name, 'icon-md')}
                <span style="font-size:12px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:100%;">${esc(c.meta.name)}</span>
                <span class="mono muted" style="font-size:10.5px;">${c.owned ? `LV.${c.level} · C${c.constellation}` : 'UNOWNED'}</span>
              </button>`;
          })
          .join('')}
      </div>
    </div>
  `;

  container.querySelectorAll('[data-m-rown]').forEach((b) =>
    b.addEventListener('click', () => {
      state.rosterOwnership = b.dataset.mRown;
      renderActiveView();
    })
  );
  container.querySelectorAll('[data-m-rrar]').forEach((b) =>
    b.addEventListener('click', () => {
      state.rosterRarity = b.dataset.mRrar;
      renderActiveView();
    })
  );
  const deb = debounce(() => renderActiveView(), 120);
  document.getElementById('m-roster-search')?.addEventListener('input', (e) => {
    state.rosterSearch = e.target.value;
    deb();
  });
  container.querySelectorAll('[data-m-open-char]').forEach((b) =>
    b.addEventListener('click', () => {
      state.inspectedCharKey = b.dataset.mOpenChar;
      renderActiveView();
    })
  );
}

/* ---------- 4. Mobile Armory (1-Col Touch List default + LIST|GRID toggle) ---------- */
function renderMobileArmory(container, account, ctx) {
  const { state, esc, renderRefinementPips, openWeaponInspector, debounce, renderActiveView } = ctx;
  const mode = getMobileArmoryMode();
  const ownedWeapons = (account.weapons || []).map((w) => ({ ...w, owned: true }));
  const ownedKeys = new Set(ownedWeapons.map((w) => w.key));
  const unownedWeapons = getAllWeaponKeys()
    .filter((k) => !ownedKeys.has(k))
    .map((k) => ({ key: k, owned: false, level: 0, refinement: 1, location: '' }));
  const allWeapons = [...ownedWeapons, ...unownedWeapons];

  const q = (state.armorySearch || '').trim().toLowerCase();
  const filtered = allWeapons
    .filter((w) => (state.armoryOwnership === 'owned' ? w.owned : state.armoryOwnership === 'unowned' ? !w.owned : true))
    .filter((w) => (state.armoryCustody === 'issued' ? w.owned && Boolean(w.location) : state.armoryCustody === 'vault' ? w.owned && !w.location : true))
    .filter((w) => {
      const m = getWeaponMeta(w.key);
      if (state.armoryRarity === '5★' && Number(m.rarity) !== 5) return false;
      if (state.armoryRarity === '4★' && Number(m.rarity) !== 4) return false;
      if (state.armoryFilter !== 'All' && m.weaponType !== state.armoryFilter) return false;
      if (q) {
        const holder = w.location ? getCharacterMeta(w.location).name.toLowerCase() : '';
        return m.name.toLowerCase().includes(q) || holder.includes(q);
      }
      return true;
    })
    .sort((a, b) => Number(b.owned) - Number(a.owned) || (b.level || 0) - (a.level || 0) || (getWeaponMeta(b.key).rarity || 0) - (getWeaponMeta(a.key).rarity || 0));

  const wepIdxRaw = getWeaponsIndex();
  const wepIdxList = Array.isArray(wepIdxRaw) ? wepIdxRaw : Array.isArray(wepIdxRaw?.weapons) ? wepIdxRaw.weapons : [];
  const wepIdxMap = new Map(wepIdxList.map((entry) => [normalizeAssetKey(entry.key), entry]));

  container.innerHTML = `
    <div class="m-stack">
      <div class="m-segmented" role="group" aria-label="Weapon ownership">
        ${['owned', 'all', 'unowned']
          .map(
            (o) =>
              `<button type="button" class="m-seg-btn mono ${state.armoryOwnership === o ? 'active' : ''}" data-m-aown="${o}" aria-pressed="${state.armoryOwnership === o}">${o === 'owned' ? 'Owned' : o === 'all' ? 'All' : 'Unowned'}</button>`
          )
          .join('')}
      </div>

      <div class="m-armory-selects">
        <select id="m-armory-custody" class="m-ios-select mono" aria-label="Filter by custody">
          <option value="all" ${state.armoryCustody === 'all' ? 'selected' : ''}>Custody: All</option>
          <option value="issued" ${state.armoryCustody === 'issued' ? 'selected' : ''}>Equipped</option>
          <option value="vault" ${state.armoryCustody === 'vault' ? 'selected' : ''}>In Vault</option>
        </select>
        <select id="m-armory-rarity" class="m-ios-select mono" aria-label="Filter by rarity">
          <option value="All" ${state.armoryRarity === 'All' ? 'selected' : ''}>Rarity: All</option>
          <option value="5★" ${state.armoryRarity === '5★' ? 'selected' : ''}>5★ Only</option>
          <option value="4★" ${state.armoryRarity === '4★' ? 'selected' : ''}>4★ Only</option>
        </select>
        <select id="m-armory-type" class="m-ios-select mono" aria-label="Filter by weapon type">
          ${['All', 'Sword', 'Claymore', 'Polearm', 'Bow', 'Catalyst']
            .map((f) => `<option value="${f}" ${state.armoryFilter === f ? 'selected' : ''}>${f === 'All' ? 'Type: All' : f}</option>`)
            .join('')}
        </select>
      </div>

      <div style="display:flex;align-items:center;gap:8px;">
        <input type="search" id="m-armory-search" class="m-ios-search" style="flex:1;min-width:0;" aria-label="Filter weapons or holder" placeholder="Filter weapons or holder..." value="${esc(state.armorySearch || '')}" />
        <div class="m-segmented" role="group" aria-label="Armory layout" style="flex-shrink:0;">
          <button type="button" class="m-seg-btn mono ${mode === 'list' ? 'active' : ''}" data-m-amode="list" aria-pressed="${mode === 'list'}">LIST</button>
          <button type="button" class="m-seg-btn mono ${mode === 'grid' ? 'active' : ''}" data-m-amode="grid" aria-pressed="${mode === 'grid'}">GRID</button>
        </div>
      </div>

      ${
        mode === 'list'
          ? `<div class="m-armory-list">
               ${filtered
                 .map((w, idx) => {
                   const m = getWeaponMeta(w.key);
                   const holder = w.owned && w.location ? getCharacterMeta(w.location).name : '';
                   const rar = Number(m.rarity) || 4;
                   return `
                     <button type="button" class="m-wep-row ${w.owned ? '' : 'is-unowned'}" data-m-wep="${idx}">
                       ${renderAssetIcon('weapons', w.key, m.name, 'icon-sm')}
                       <div style="min-width:0;flex:1;">
                         <div style="display:flex;align-items:center;gap:6px;">
                           <span style="font-size:13.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(m.name)}</span>
                           <span class="p-wep-star-slab mono" data-rarity="${rar}">${rar}★</span>
                         </div>
                         <div class="mono" style="display:flex;align-items:center;gap:8px;margin-top:3px;font-size:11px;color:#B8C5DF;">
                           ${w.owned ? `<span>LV.${w.level || 1}</span>${renderRefinementPips(w.refinement || 1)}` : '<span>ARCHIVE</span>'}
                           <span style="margin-left:auto;color:${holder ? '#5EEAD4' : '#FBBF24'};">${holder ? esc(holder) : w.owned ? 'IN VAULT' : ''}</span>
                         </div>
                       </div>
                     </button>`;
                 })
                 .join('')}
             </div>`
          : `<div class="m-armory-grid-2">
               ${filtered
                 .map((w, idx) => {
                   const m = getWeaponMeta(w.key);
                   const holder = w.owned && w.location ? getCharacterMeta(w.location).name : '';
                   const rar = Number(m.rarity) || 4;
                   const wStats = wepIdxMap.get(normalizeAssetKey(w.key));
                   return `
                     <button type="button" class="m-wep-card" data-m-wep="${idx}">
                       <div style="display:flex;align-items:center;justify-content:space-between;">
                         ${renderAssetIcon('weapons', w.key, m.name, 'icon-sm')}
                         <span class="p-wep-star-slab mono" data-rarity="${rar}">${rar}★</span>
                       </div>
                       <div style="font-size:12.5px;font-weight:600;line-height:1.25;">${esc(m.name)}</div>
                       <div class="mono muted" style="font-size:10.5px;">${w.owned ? `LV.${w.level || 1} · R${w.refinement || 1}` : wStats?.baseAtk90 ? `ATK ${Math.round(wStats.baseAtk90)}` : ''}</div>
                       <div class="mono" style="font-size:10.5px;color:${holder ? '#5EEAD4' : '#FBBF24'};">${holder ? esc(holder) : w.owned ? 'IN VAULT' : 'ARCHIVE'}</div>
                     </button>`;
                 })
                 .join('')}
             </div>`
      }
    </div>
  `;

  container.querySelectorAll('[data-m-aown]').forEach((b) => b.addEventListener('click', () => { state.armoryOwnership = b.dataset.mAown; renderActiveView(); }));
  document.getElementById('m-armory-custody')?.addEventListener('change', (e) => { state.armoryCustody = e.target.value; renderActiveView(); });
  document.getElementById('m-armory-rarity')?.addEventListener('change', (e) => { state.armoryRarity = e.target.value; renderActiveView(); });
  document.getElementById('m-armory-type')?.addEventListener('change', (e) => { state.armoryFilter = e.target.value; renderActiveView(); });
  container.querySelectorAll('[data-m-amode]').forEach((b) => b.addEventListener('click', () => { setMobileArmoryMode(b.dataset.mAmode); renderActiveView(); }));

  const deb = debounce(() => renderActiveView(), 120);
  document.getElementById('m-armory-search')?.addEventListener('input', (e) => {
    state.armorySearch = e.target.value;
    deb();
  });

  container.querySelectorAll('[data-m-wep]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.mWep);
      openWeaponInspector(filtered[idx], btn, null, {
        drawer: true,
        list: filtered,
        allOwned: ownedWeapons,
        index: idx
      });
    });
  });
}

/* ---------- 5. Mobile Teams Lab (2x2 Direct-Tap Party Grid) ---------- */
function renderMobileTeams(container, account, ctx) {
  const { state, esc, readOnly, setActiveTab, renderDesktopFallback } = ctx;
  if (state.teamsSubTab === 'synergy') {
    renderDesktopFallback();
    return;
  }
  const teams = account.teams || [];
  const charMap = new Map((account.characters || []).map((c) => [c.key, c]));

  container.innerHTML = `
    <div class="m-stack">
      <div class="m-segmented" role="tablist" aria-label="Teams mode">
        <button type="button" class="m-seg-btn mono active" data-m-tmtab="reels">REELS (${teams.length})</button>
        <button type="button" class="m-seg-btn mono" data-m-tmtab="synergy">SYNERGY LAB</button>
      </div>

      ${
        teams.length
          ? teams
              .map((t, idx) => {
                const members = (t.members || []).slice(0, 4);
                return `
                  <article class="m-card">
                    <div class="m-pf-top-row" style="margin-bottom:8px;">
                      <strong style="font-family:var(--p-font-display);letter-spacing:0.06em;font-size:15px;">${esc(t.name || `REEL ${idx + 1}`).toUpperCase()}</strong>
                      <span class="p-badge mono">REEL ${String(idx + 1).padStart(2, '0')}</span>
                    </div>
                    <div class="m-party-grid">
                      ${members
                        .map((m) => {
                          const cm = getCharacterMeta(m.characterKey);
                          const ow = charMap.get(m.characterKey);
                          const el = String(cm.element || '').toLowerCase();
                          return `
                            <button type="button" class="m-party-slot" data-el="${esc(el)}" data-m-jump-char="${esc(m.characterKey)}">
                              ${renderAssetIcon('characters', m.characterKey, cm.name, 'icon-xs')}
                              <div style="min-width:0;">
                                <div style="font-size:12.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(cm.name)}</div>
                                <div class="mono muted" style="font-size:10.5px;">${ow ? `LV.${ow.level || 1} · C${ow.constellation || 0}` : 'UNOWNED'}</div>
                              </div>
                            </button>`;
                        })
                        .join('')}
                    </div>
                    ${
                      t.testLab?.rotationFeel
                        ? `<div class="mono" style="margin-top:8px;padding-top:8px;border-top:1px dashed rgba(212,175,55,0.28);font-size:11.5px;color:#D2DDF0;">${esc(t.testLab.rotationFeel)}</div>`
                        : ''
                    }
                  </article>`;
              })
              .join('')
          : `<div class="m-card muted">No saved teams yet. Switch to Synergy Lab to build a squad.</div>`
      }
    </div>
  `;

  container.querySelectorAll('[data-m-tmtab]').forEach((b) =>
    b.addEventListener('click', () => {
      state.teamsSubTab = b.dataset.mTmtab;
      ctx.renderActiveView();
    })
  );
  container.querySelectorAll('[data-m-jump-char]').forEach((b) =>
    b.addEventListener('click', () => {
      state.inspectedCharKey = b.dataset.mJumpChar;
      setActiveTab('roster');
    })
  );
}

/* ---------- 6. Mobile Vault (Native iOS Material Grid & Bottom Sheet) ---------- */
function renderMobileVault(container, account, ctx) {
  const {
    state,
    esc,
    readOnly,
    debounce,
    classifyVaultCategory,
    getMaterialMeta,
    getMaterialDetails,
    commitInventoryItem,
    renderActiveView
  } = ctx;
  const inv = account.inventory || {};
  const patchCal = getPatchCalendarInfo(state.serverId || 'NA');
  const queue = sortAndLabelPrefarmQueue(account.prefarmQueue || []);
  const sharedPool = calculatePrioritySharedPool(queue, inv, account.wallet || null, patchCal.inGameDay);
  const neededMap = new Map((Array.isArray(sharedPool) ? sharedPool : []).map((i) => [i.key, i.neededTotal || 0]));

  const getCount = (val) => {
    if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
    if (val && typeof val === 'object') return Number(val.count ?? val.raw_count ?? 0) || 0;
    return Number(val || 0) || 0;
  };

  const rows = Object.entries(inv).map(([key, val]) => {
    const meta = getMaterialMeta(key);
    const needed = neededMap.get(key) || 0;
    const owned = getCount(val);
    const category = classifyVaultCategory(meta, key);
    return {
      key,
      name: meta?.name || key,
      rarity: Number(meta?.rarity) || 3,
      category,
      owned,
      needed,
      net: owned - needed
    };
  });

  const cats = ['All', 'Deficit', 'Talent Books', 'Weapon Mats', 'Boss Drops', 'Weekly Boss', 'Local Specialties', 'Enemy Drops', 'Gems'];
  const activeCat = state.vaultCategory || 'All';
  const q = (state.vaultSearch || '').trim().toLowerCase();

  const filtered = rows
    .filter((r) => (activeCat === 'All' ? true : activeCat === 'Deficit' ? r.needed > 0 && r.net < 0 : r.category === activeCat))
    .filter((r) => !q || r.name.toLowerCase().includes(q) || r.category.toLowerCase().includes(q))
    .sort((a, b) => (a.needed && a.net < 0 ? -1 : 0) - (b.needed && b.net < 0 ? -1 : 0) || b.needed - a.needed || b.rarity - a.rarity || a.name.localeCompare(b.name));

  container.innerHTML = `
    <div class="m-stack">
      <input type="search" id="m-vault-search" class="m-ios-search" aria-label="Search vault materials" placeholder="Search materials..." value="${esc(state.vaultSearch || '')}" />

      <div class="m-chip-strip" role="group" aria-label="Material category">
        ${cats
          .map((c) => `<button type="button" class="m-chip mono ${activeCat === c ? 'active' : ''}" data-m-vcat="${esc(c)}" aria-pressed="${activeCat === c}">${esc(c)}</button>`)
          .join('')}
      </div>

      <div class="mono muted" style="font-size:11px;padding:0 2px;">${filtered.length} ITEMS · TAP ANY ITEM TO INSPECT OR EDIT</div>

      <div class="m-vault-grid">
        ${
          filtered.length
            ? filtered
                .slice(0, 160)
                .map(
                  (r) => `
                <button type="button" class="m-vault-tile ${r.needed && r.net < 0 ? 'is-deficit' : ''}" data-m-vopen="${esc(r.key)}">
                  <div class="m-vault-tile-top mono">
                    <span class="muted" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(r.category)}</span>
                    ${
                      r.needed
                        ? `<span class="${r.net < 0 ? 'text-coral' : 'text-mint'}">${r.net < 0 ? r.net.toLocaleString() : '✓'}</span>`
                        : `<span class="muted">${r.rarity}★</span>`
                    }
                  </div>
                  <div class="m-vault-tile-mid">
                    ${renderAssetIcon('materials', r.key, r.name, 'icon-xs')}
                    <span class="m-vault-tile-name">${esc(r.name)}</span>
                  </div>
                  <div class="m-vault-tile-foot mono">
                    <span class="muted">BAG</span>
                    <strong>${r.owned.toLocaleString()}</strong>
                  </div>
                </button>`
                )
                .join('')
            : '<div class="m-card muted" style="grid-column:1/-1;">No materials match your filter.</div>'
        }
      </div>
    </div>
  `;

  container.querySelectorAll('[data-m-vcat]').forEach((b) =>
    b.addEventListener('click', () => {
      state.vaultCategory = b.dataset.mVcat;
      renderActiveView();
    })
  );

  const deb = debounce(() => renderActiveView(), 120);
  document.getElementById('m-vault-search')?.addEventListener('input', (e) => {
    state.vaultSearch = e.target.value;
    deb();
  });

  container.querySelectorAll('[data-m-vopen]').forEach((tile) => {
    tile.addEventListener('click', async () => {
      const rowObj = rows.find((x) => x.key === tile.dataset.mVopen);
      if (!rowObj) return;
      const modal = document.getElementById('proto-artifact-modal');
      const titleEl = document.getElementById('proto-artifact-title');
      const bodyEl = document.getElementById('proto-artifact-body');
      if (!modal || !titleEl || !bodyEl) return;

      titleEl.textContent = rowObj.name;
      const renderSheet = (details, loading = false) => {
        const desc = String(details?.description || (loading ? 'Loading archive entry...' : 'No archive description available.'))
          .replace(/\\n/g, '\n')
          .replace(/<\/?(?:color|i|b)[^>]*>/gi, '')
          .trim();
        const sources = (Array.isArray(details?.sources) ? details.sources : [])
          .map((s) => (/^Placeholder\s*[-–]\s*Craftable/i.test(String(s)) ? 'Crafted at Alchemy Bench' : String(s).replace(/\\n/g, ' ').trim()))
          .filter(Boolean);

        bodyEl.innerHTML = `
          <div style="display:flex;align-items:center;gap:12px;margin-bottom:12px;">
            ${renderAssetIcon('materials', rowObj.key, rowObj.name, 'icon-md')}
            <div style="min-width:0;flex:1;">
              <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;">
                <span class="p-badge mono">${esc(rowObj.category)}</span>
                <span class="mono text-gold">${'★'.repeat(Math.max(1, Math.min(5, rowObj.rarity)))}</span>
              </div>
              ${
                rowObj.needed
                  ? `<div class="mono ${rowObj.net < 0 ? 'text-coral' : 'text-mint'}" style="font-size:12px;margin-top:4px;">${rowObj.net < 0 ? `Need ${Math.abs(rowObj.net).toLocaleString()} more` : 'Queue covered ✓'}</div>`
                  : ''
              }
            </div>
          </div>
          <div class="m-card" style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:12px;">
            <span class="mono muted" style="font-size:12px;">IN BAG</span>
            <div style="display:flex;align-items:center;gap:6px;">
              <input type="number" min="0" id="m-vm-count" class="m-ios-search mono" style="width:92px;text-align:center;" value="${rowObj.owned}" ${readOnly ? 'disabled' : ''} />
              ${!readOnly ? `<button type="button" class="m-step-btn mono" data-m-vm-delta="1">+1</button><button type="button" class="m-step-btn mono" data-m-vm-delta="10">+10</button>` : ''}
            </div>
          </div>
          <p style="font-size:13px;line-height:1.45;color:#CBD5E8;margin:0 0 12px;">${esc(desc)}</p>
          ${
            sources.length
              ? `<div class="mono muted" style="font-size:11px;margin-bottom:6px;">SOURCES</div><ul style="margin:0;padding-left:18px;font-size:12.5px;color:#E2E8F5;display:flex;flex-direction:column;gap:4px;">${sources.map((s) => `<li>${esc(s)}</li>`).join('')}</ul>`
              : ''
          }
        `;
        const inp = document.getElementById('m-vm-count');
        inp?.addEventListener('change', async () => {
          const next = Math.max(0, Number(inp.value || 0));
          rowObj.owned = next;
          rowObj.net = next - rowObj.needed;
          await commitInventoryItem(rowObj.key, next);
          renderActiveView();
        });
        bodyEl.querySelectorAll('[data-m-vm-delta]').forEach((btn) =>
          btn.addEventListener('click', async () => {
            const next = Math.max(0, rowObj.owned + Number(btn.dataset.mVmDelta || 1));
            rowObj.owned = next;
            rowObj.net = next - rowObj.needed;
            if (inp) inp.value = String(next);
            await commitInventoryItem(rowObj.key, next);
            renderActiveView();
          })
        );
      };

      renderSheet(null, true);
      modal._openModal?.(tile);
      const details = await getMaterialDetails(rowObj.key);
      if (!modal.hidden && titleEl.textContent === rowObj.name) {
        renderSheet(details, false);
      }
    });
  });
}

/* ---------- Native iOS Chrome, Gestures & Entrypoint ---------- */
let mobileChromeInitialized = false;
let activeBackHandler = null;

function syncIosDetailNav(detailConfig, escFn = (s) => String(s ?? '')) {
  const bar = document.querySelector('.proto-command-bar');
  if (!bar) return;
  let detailEl = document.getElementById('m-ios-detail-bar');
  if (!detailConfig) {
    bar.classList.remove('is-detail-nav');
    if (detailEl) detailEl.remove();
    activeBackHandler = null;
    return;
  }
  activeBackHandler = detailConfig.onBack || null;
  bar.classList.add('is-detail-nav');
  if (!detailEl) {
    detailEl = document.createElement('div');
    detailEl.id = 'm-ios-detail-bar';
    detailEl.className = 'm-ios-detail-bar';
    bar.appendChild(detailEl);
  }
  detailEl.innerHTML = `
    <button type="button" class="m-ios-back-btn" id="m-ios-back-btn">
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 18 9 12 15 6"/></svg>
      <span>${escFn(detailConfig.backLabel || 'Back')}</span>
    </button>
    <div class="m-ios-detail-title">${escFn(detailConfig.title || '')}</div>
    <div class="m-ios-detail-meta mono">${escFn(detailConfig.metaText || '')}</div>
  `;
  document.getElementById('m-ios-back-btn')?.addEventListener('click', () => {
    if (activeBackHandler) activeBackHandler();
  });
}

function initMobileIosChrome(ctx) {
  const nav = document.querySelector('.proto-nav');
  const shell = document.getElementById('proto-shell');
  if (nav && shell && nav.parentElement !== shell) {
    shell.appendChild(nav);
  }
  if (mobileChromeInitialized) return;
  mobileChromeInitialized = true;

  // Shorten "Teams Lab" -> "Teams" for clean 6-tab iOS spacing
  const teamsLabel = nav?.querySelector('[data-ptab="teams"] span');
  if (teamsLabel && teamsLabel.textContent.trim() === 'Teams Lab') {
    teamsLabel.textContent = 'Teams';
  }

  // Standard iOS UITabBarController behavior: tapping active tab scrolls to top (or pops detail)
  nav?.querySelectorAll('[data-ptab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tab = btn.dataset.ptab;
      if (ctx.state.activeTab === tab) {
        if (tab === 'roster' && ctx.state.inspectedCharKey) {
          ctx.state.inspectedCharKey = null;
          ctx.renderActiveView();
        }
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    });
  });

  // Left-edge swipe-right gesture to pop back from detail screens (native iOS feel)
  let edgeStartX = 0;
  let edgeStartY = 0;
  let trackingEdge = false;
  document.addEventListener(
    'touchstart',
    (e) => {
      if (!activeBackHandler || e.touches.length !== 1) return;
      const t = e.touches[0];
      if (t.clientX <= 28) {
        edgeStartX = t.clientX;
        edgeStartY = t.clientY;
        trackingEdge = true;
      }
    },
    { passive: true }
  );
  document.addEventListener(
    'touchend',
    (e) => {
      if (!trackingEdge) return;
      trackingEdge = false;
      const t = e.changedTouches[0];
      if (!t) return;
      const dx = t.clientX - edgeStartX;
      const dy = Math.abs(t.clientY - edgeStartY);
      if (dx > 64 && dy < 52 && activeBackHandler) {
        activeBackHandler();
      }
    },
    { passive: true }
  );

  document.addEventListener(
    'touchcancel',
    () => {
      trackingEdge = false;
    },
    { passive: true }
  );

  // Swipe-down to dismiss on all iOS bottom sheets
  document.querySelectorAll('.p-modal-backdrop').forEach((backdrop) => {
    const sheet = backdrop.querySelector('.p-modal');
    if (!sheet) return;
    let startY = 0;
    let dragging = false;
    let deltaY = 0;
    const resetSheetDrag = (shouldClose = false) => {
      if (!dragging) return;
      dragging = false;
      sheet.classList.remove('m-sheet-dragging');
      sheet.style.transform = '';
      if (shouldClose) backdrop._closeModal?.();
      deltaY = 0;
    };
    sheet.addEventListener(
      'touchstart',
      (e) => {
        if (e.touches.length !== 1) return;
        const body = sheet.querySelector('.p-modal-body');
        const onHead = Boolean(e.target.closest('.p-modal-head'));
        if (onHead || !body || body.scrollTop <= 0) {
          startY = e.touches[0].clientY;
          deltaY = 0;
          dragging = true;
        }
      },
      { passive: true }
    );
    sheet.addEventListener(
      'touchmove',
      (e) => {
        if (!dragging || e.touches.length !== 1) return;
        const dy = e.touches[0].clientY - startY;
        if (dy > 6) {
          deltaY = dy;
          sheet.classList.add('m-sheet-dragging');
          sheet.style.transform = `translate3d(0, ${dy}px, 0)`;
        }
      },
      { passive: true }
    );
    sheet.addEventListener('touchend', () => resetSheetDrag(deltaY > 82), { passive: true });
    sheet.addEventListener('touchcancel', () => resetSheetDrag(false), { passive: true });
  });

  // Native iOS Pull-to-Refresh (UIRefreshControl)
  let ptrEl = document.getElementById('m-ptr-indicator');
  if (!ptrEl) {
    ptrEl = document.createElement('div');
    ptrEl.id = 'm-ptr-indicator';
    ptrEl.className = 'm-ptr-indicator';
    ptrEl.setAttribute('aria-live', 'polite');
    ptrEl.innerHTML = `<div class="m-ptr-pill"><span class="m-ptr-spinner" aria-hidden="true"></span><span class="m-ptr-label">Pull to refresh</span></div>`;
    document.body.appendChild(ptrEl);
  }
  const ptrLabel = ptrEl.querySelector('.m-ptr-label');
  const ptrSpinner = ptrEl.querySelector('.m-ptr-spinner');
  let ptrStartX = 0;
  let ptrStartY = 0;
  let ptrPull = 0;
  let ptrActive = false;
  let ptrRefreshing = false;
  const PTR_THRESHOLD = 62;

  const resetPtr = () => {
    ptrActive = false;
    ptrPull = 0;
    ptrEl.classList.remove('is-dragging', 'is-ready', 'is-loading');
    ptrEl.style.transform = 'translate3d(-50%, -48px, 0)';
    ptrEl.style.opacity = '0';
    if (ptrSpinner) ptrSpinner.style.transform = '';
    if (ptrLabel) ptrLabel.textContent = 'Pull to refresh';
  };

  document.addEventListener(
    'touchstart',
    (e) => {
      if (ptrRefreshing || e.touches.length !== 1) return;
      if (window.scrollY > 2) return;
      if (document.querySelector('.p-modal-backdrop:not([hidden])')) return;
      ptrStartX = e.touches[0].clientX;
      ptrStartY = e.touches[0].clientY;
      ptrPull = 0;
      ptrActive = true;
    },
    { passive: true }
  );

  document.addEventListener(
    'touchmove',
    (e) => {
      if (!ptrActive || ptrRefreshing || e.touches.length !== 1) return;
      if (window.scrollY > 2) {
        resetPtr();
        return;
      }
      const dx = Math.abs(e.touches[0].clientX - ptrStartX);
      const dy = e.touches[0].clientY - ptrStartY;
      if (dy <= 10 || dy < dx * 1.4) {
        if (ptrPull > 0) resetPtr();
        return;
      }
      ptrPull = Math.min(88, Math.pow(dy, 0.82));
      const ready = ptrPull >= PTR_THRESHOLD;
      ptrEl.classList.add('is-dragging');
      ptrEl.classList.toggle('is-ready', ready);
      ptrEl.style.transform = `translate3d(-50%, ${Math.round(ptrPull - 46)}px, 0)`;
      ptrEl.style.opacity = String(Math.min(1, ptrPull / 42));
      if (ptrSpinner) ptrSpinner.style.transform = `rotate(${Math.round(ptrPull * 4)}deg)`;
      if (ptrLabel) ptrLabel.textContent = ready ? 'Release to refresh' : 'Pull to refresh';
    },
    { passive: true }
  );

  document.addEventListener(
    'touchend',
    async () => {
      if (!ptrActive || ptrRefreshing) return;
      const shouldRefresh = ptrPull >= PTR_THRESHOLD;
      ptrActive = false;
      if (!shouldRefresh) {
        resetPtr();
        return;
      }
      ptrRefreshing = true;
      ptrEl.classList.remove('is-dragging', 'is-ready');
      ptrEl.classList.add('is-loading');
      ptrEl.style.transform = 'translate3d(-50%, 10px, 0)';
      ptrEl.style.opacity = '1';
      if (ptrSpinner) ptrSpinner.style.transform = '';
      if (ptrLabel) ptrLabel.textContent = 'Refreshing archive...';
      try {
        if (typeof ctx.refreshAccountData === 'function') {
          await ctx.refreshAccountData();
        } else {
          window.location.reload();
        }
      } finally {
        setTimeout(() => {
          ptrRefreshing = false;
          resetPtr();
        }, 320);
      }
    },
    { passive: true }
  );

  document.addEventListener(
    'touchcancel',
    () => {
      if (!ptrRefreshing) resetPtr();
    },
    { passive: true }
  );
}

export function renderMobileView(tab, container, account, ctx) {
  initMobileIosChrome(ctx);
  if (!(tab === 'roster' && ctx.state.inspectedCharKey)) {
    syncIosDetailNav(null);
  }
  if (tab === 'hud') return renderMobileToday(container, account, ctx);
  if (tab === 'prefarm') return renderMobilePrefarm(container, account, ctx);
  if (tab === 'roster') return renderMobileRoster(container, account, ctx);
  if (tab === 'armory') return renderMobileArmory(container, account, ctx);
  if (tab === 'teams') return renderMobileTeams(container, account, ctx);
  if (tab === 'vault') return renderMobileVault(container, account, ctx);
  return ctx.renderDesktopFallback();
}
