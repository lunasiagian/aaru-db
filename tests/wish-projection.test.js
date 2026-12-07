import assert from 'node:assert/strict';
import { calcPullQueueWaterfall, calcWishGoalProjection } from '../js/calculations.js';

const fixedNow = new Date('2026-12-03T00:00:00').getTime(); // 13 days before 2026-12-16

// 1. Liquid pulls must NEVER include charPity or weaponPity
const p1 = calcWishGoalProjection(
  {
    primogems: 0,
    intertwinedFates: 135,
    wishGoal: {
      targetDate: '2026-12-16',
      charPity: 65,
      charGuaranteed: true,
      weaponPity: 40,
      weaponFatePoints: 0,
      hasWelkin: true,
      welkinDaysLeft: 5,
      hasBattlePass: true,
      bpLevel: 50
    }
  },
  null,
  fixedNow
);

assert.equal(p1.daysRemaining, 13);
assert.equal(p1.currentPulls, 135);
// BP Lv.50 => 0 remaining fates, 0 remaining primos
assert.equal(p1.remainingBpFates, 0);
assert.equal(p1.remainingBpPrimos, 0);
// Welkin capped at min(5, 13) = 5 days => 5*90 = 450 primos; Commissions 13*60 = 780 primos; total = 1230 => floor(1230/160) = 7 pulls
assert.equal(p1.activeWelkinDays, 5);
assert.equal(p1.commPrimos, 780);
assert.equal(p1.welkinPrimos, 450);
assert.equal(p1.projectedLiquidPulls, 135 + 7);
assert.equal(p1.projectedTotalPulls, 142); // strictly pity-free!

// 2. Character Banner track (pity 65, Guaranteed => 12 to soft, 25 to hard)
assert.equal(p1.charTrack.toNextSoft, 12);
assert.equal(p1.charTrack.toNextHard, 25);
assert.equal(p1.charTrack.toGuaranteedC0Hard, 25);
assert.equal(p1.charTrack.canGuaranteeC0, true);
assert.equal(p1.charTrack.leftoverAfterC0Hard, 142 - 25);

// 3. Weapon Banner track (pity 40, 0 Fate Points => 26 to soft, 40 to next hard, 120 to guaranteed R1 hard)
assert.equal(p1.weaponTrack.toNextSoft, 26);
assert.equal(p1.weaponTrack.toNextHard, 40);
assert.equal(p1.weaponTrack.toGuaranteedR1Hard, 120);
assert.equal(p1.weaponTrack.canGuaranteeR1Solo, true);
// Both C0 (25) + R1 (120) = 145 > 142 liquid => cannot hard-guarantee both
assert.equal(p1.weaponTrack.canGuaranteeBothHard, false);

// 4. Weapon Banner with 1 Fate Point (pity 40 => 40 to guaranteed R1 hard; 25 + 40 = 65 <= 142)
const p2 = calcWishGoalProjection(
  {
    primogems: 0,
    intertwinedFates: 135,
    wishGoal: {
      targetDate: '2026-12-16',
      charPity: 65,
      charGuaranteed: true,
      weaponPity: 40,
      weaponFatePoints: 1,
      hasWelkin: false,
      welkinDaysLeft: 0,
      hasBattlePass: false,
      bpLevel: 50
    }
  },
  null,
  fixedNow
);
assert.equal(p2.weaponTrack.toGuaranteedR1Hard, 40);
assert.equal(p2.weaponTrack.canGuaranteeBothHard, true);

// 5. Unconfigured wallet defaults to conservative F2P (no paid Welkin or Gnostic Hymn)
const pF2p = calcWishGoalProjection({ primogems: 1600, intertwinedFates: 5 }, { daysRemaining: 10 }, fixedNow);
assert.equal(pF2p.hasWelkin, false);
assert.equal(pF2p.activeWelkinDays, 0);
assert.equal(pF2p.hasBattlePass, false);
assert.equal(pF2p.remainingBpFates, 0);
assert.equal(pF2p.daysRemaining, 10);
// 10d * 60 = 600 primos + 1600 = 2200 => floor(2200/160) = 13 + 5 = 18 pulls
assert.equal(pF2p.projectedLiquidPulls, 18);

// 6. Multi-goal summaries (C0, C0R1, C2R1, R1)
const pC0 = calcWishGoalProjection(
  { primogems: 0, intertwinedFates: 90, wishGoal: { pullGoal: 'C0', charPity: 20, charGuaranteed: true } },
  { daysRemaining: 0 },
  fixedNow
);
assert.equal(pC0.goalSummary.id, 'C0');
assert.equal(pC0.goalSummary.usesWeapon, false);
assert.equal(pC0.goalSummary.needHard, 70);
assert.equal(pC0.goalSummary.canGuaranteeHard, true);
assert.equal(pC0.goalSummary.bufferHard, 20);

const pC2R1 = calcWishGoalProjection(
  { primogems: 0, intertwinedFates: 500, wishGoal: { pullGoal: 'C2R1', charPity: 0, charGuaranteed: false, weaponPity: 0, weaponFatePoints: 0 } },
  { daysRemaining: 0 },
  fixedNow
);
assert.equal(pC2R1.goalSummary.needHard, 180 + 360 + 160);
assert.equal(pC2R1.goalSummary.canGuaranteeHard, false);

// 7. Multi-Phase Pull Queue Waterfall (Anastasya C0 -> Danica C0 -> Anastasya Sig R1 -> Varka C0)
const pq = calcPullQueueWaterfall(
  {
    primogems: 0,
    intertwinedFates: 200,
    wishGoal: { charPity: 30, charGuaranteed: true, weaponPity: 10, weaponFatePoints: 1 }
  },
  [
    { id: '1', label: 'Anastasya', kind: 'character', target: 'C0', phase: '7.3-1' },
    { id: '2', label: 'Anastasya Sig', kind: 'weapon', target: 'R1', phase: '7.3-1', coFeaturedUseful: true },
    { id: '3', label: 'Danica', kind: 'character', target: 'C0', phase: '7.3-1' },
    { id: '4', label: 'Varka', kind: 'character', target: 'C0', phase: '7.3-2' }
  ],
  { baseDaysToNext: 10, timing: 'end', simulateWelkin: false, nowMs: fixedNow }
);
assert.equal(pq.steps.length, 4);
// Step 1: Anastasya C0 at pity 30 guaranteed => 60 hard
assert.equal(pq.steps[0].costHard, 60);
// Step 2: Anastasya Sig on future banner resets Fate Points to 0 => 150 hard (160 - 10 pity)
assert.equal(pq.steps[1].costHard, 150);
assert.equal(pq.steps[1].win1stHard, 70);
// Step 3: Danica C0 after Anastasya resets char pity/guarantee => 180 hard
assert.equal(pq.steps[2].costHard, 180);
// Pull-order guardrail detects Anastasya Sig before Danica in 7.3-1
assert.equal(pq.orderWarnings.length, 1);
assert.ok(pq.orderWarnings[0].message.includes('Danica'));
// Welkin bonus if added should be positive when user has 0 Welkin days
assert.ok(pq.welkinBonusIfAdded > 0);

console.log('wish-projection.test.js: all assertions passed!');
