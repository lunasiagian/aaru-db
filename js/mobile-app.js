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

    container.innerHTML = `
      <div class="m-stack">
        <div style="display:flex;align-items:center;justify-content:space-between;">
          <button type="button" class="p-btn p-btn-ghost p-btn-sm mono" id="m-dossier-back">← Characters</button>
          <span class="p-badge mono">${owned ? `LV.${owned.level || 1} · C${owned.constellation || 0}` : 'UNOWNED'}</span>
        </div>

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
      <div class="m-chip-strip">
        ${['owned', 'all', 'unowned']
          .map((o) => `<button type="button" class="m-chip mono ${state.rosterOwnership === o ? 'active' : ''}" data-m-rown="${o}">${o.toUpperCase()}</button>`)
          .join('')}
        ${['All', '5★', '4★']
          .map((r) => `<button type="button" class="m-chip mono ${state.rosterRarity === r ? 'active' : ''}" data-m-rrar="${r}">${r}</button>`)
          .join('')}
      </div>
      <input type="search" id="m-roster-search" class="proto-search" style="width:100%;" placeholder="Search characters..." value="${esc(state.rosterSearch || '')}" />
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
      <div class="m-chip-strip">
        ${['owned', 'all', 'unowned'].map((o) => `<button type="button" class="m-chip mono ${state.armoryOwnership === o ? 'active' : ''}" data-m-aown="${o}">${o.toUpperCase()}</button>`).join('')}
        ${['all', 'issued', 'vault'].map((c) => `<button type="button" class="m-chip mono ${state.armoryCustody === c ? 'active' : ''}" data-m-acust="${c}">${c === 'vault' ? 'IN VAULT' : c.toUpperCase()}</button>`).join('')}
        ${['All', '5★', '4★'].map((r) => `<button type="button" class="m-chip mono ${state.armoryRarity === r ? 'active' : ''}" data-m-arar="${r}">${r}</button>`).join('')}
        ${['All', 'Sword', 'Claymore', 'Polearm', 'Bow', 'Catalyst'].map((f) => `<button type="button" class="m-chip mono ${state.armoryFilter === f ? 'active' : ''}" data-m-afilt="${f}">${f}</button>`).join('')}
      </div>

      <div style="display:flex;align-items:center;gap:8px;">
        <input type="search" id="m-armory-search" class="proto-search" style="flex:1;min-width:0;" placeholder="Filter weapons or holder..." value="${esc(state.armorySearch || '')}" />
        <div class="p-filter-pills" role="group" aria-label="Armory layout">
          <button type="button" class="p-pill-btn mono ${mode === 'list' ? 'active' : ''}" data-m-amode="list">LIST</button>
          <button type="button" class="p-pill-btn mono ${mode === 'grid' ? 'active' : ''}" data-m-amode="grid">GRID</button>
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
  container.querySelectorAll('[data-m-acust]').forEach((b) => b.addEventListener('click', () => { state.armoryCustody = b.dataset.mAcust; renderActiveView(); }));
  container.querySelectorAll('[data-m-arar]').forEach((b) => b.addEventListener('click', () => { state.armoryRarity = b.dataset.mArar; renderActiveView(); }));
  container.querySelectorAll('[data-m-afilt]').forEach((b) => b.addEventListener('click', () => { state.armoryFilter = b.dataset.mAfilt; renderActiveView(); }));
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
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
        <div class="p-filter-pills">
          <button type="button" class="p-pill-btn mono active" data-m-tmtab="reels">REELS (${teams.length})</button>
          <button type="button" class="p-pill-btn mono" data-m-tmtab="synergy">SYNERGY LAB</button>
        </div>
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

/* ---------- Entrypoint ---------- */
function ensureMobileBottomDockMounted() {
  const nav = document.querySelector('.proto-nav');
  const shell = document.getElementById('proto-shell');
  if (nav && shell && nav.parentElement !== shell) {
    shell.appendChild(nav);
  }
}

export function renderMobileView(tab, container, account, ctx) {
  ensureMobileBottomDockMounted();
  if (tab === 'hud') return renderMobileToday(container, account, ctx);
  if (tab === 'prefarm') return renderMobilePrefarm(container, account, ctx);
  if (tab === 'roster') return renderMobileRoster(container, account, ctx);
  if (tab === 'armory') return renderMobileArmory(container, account, ctx);
  if (tab === 'teams') return renderMobileTeams(container, account, ctx);
  return ctx.renderDesktopFallback();
}
