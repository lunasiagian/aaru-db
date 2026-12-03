import assert from 'node:assert/strict';
import { calcWishGoalProjection } from '../js/calculations.js';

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

console.log('wish-projection.test.js: all assertions passed!');
