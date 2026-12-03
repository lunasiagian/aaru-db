import assert from 'node:assert/strict';
import {
  evaluateAccountRosterMatch,
  formatRelativeScanAge,
  matchesExportFilename
} from '../js/export-folder-sync.js';

// 1. Filename filtering
assert.equal(matchesExportFilename('luna_2_genshin_json_exporter.json', 'luna'), true);
assert.equal(matchesExportFilename('LUNA_3_export.JSON', 'luna'), true);
assert.equal(matchesExportFilename('roy_2_genshin_json_exporter.json', 'luna'), false);
assert.equal(matchesExportFilename('notes.txt', 'luna'), false);
assert.equal(matchesExportFilename('genshin_export_2026-12-02.json', ''), true);

// 2. Relative scan age formatting
const now = 1_700_000_000_000;
assert.equal(formatRelativeScanAge(now - 20_000, now), 'just now');
assert.equal(formatRelativeScanAge(now - 5 * 60_000, now), '5m ago');
assert.equal(formatRelativeScanAge(now - 3 * 3600_000, now), '3h ago');
assert.equal(formatRelativeScanAge(now - 2 * 86400_000, now), '2d ago');

// 3. Roster safety guard — same account (with newly pulled character) passes
const lunaAccount = {
  characters: [
    { key: 'Zhongli', level: 95 },
    { key: 'Furina', level: 90 },
    { key: 'Neuvillette', level: 90 },
    { key: 'Arlecchino', level: 90 },
    { key: 'Kazuha', level: 90 },
    { key: 'Nahida', level: 90 },
    { key: 'Bennett', level: 90 },
    { key: 'Xingqiu', level: 90 },
    { key: 'Fischl', level: 90 },
    { key: 'Venti', level: 90 },
    { key: 'Xiao', level: 90 },
    { key: 'HuTao', level: 90 }
  ]
};

const sameAccountScan = {
  characters: [
    ...lunaAccount.characters,
    { key: 'Anastasya', level: 90 }
  ]
};
const okRes = evaluateAccountRosterMatch(lunaAccount, sameAccountScan);
assert.equal(okRes.mismatch, false);
assert.equal(okRes.overlapPct, 100);

// 4. Roster safety guard — different account (missing 5+ Lv.80+ chars) flags mismatch
const royScan = {
  characters: [
    { key: 'Zhongli', level: 50 },
    { key: 'Bennett', level: 80 },
    { key: 'Xingqiu', level: 80 },
    { key: 'Diluc', level: 90 },
    { key: 'Mavuika', level: 90 },
    { key: 'Citlali', level: 90 },
    { key: 'Clorinde', level: 90 },
    { key: 'Navia', level: 90 },
    { key: 'Lyney', level: 90 },
    { key: 'Ganyu', level: 90 }
  ]
};
const badRes = evaluateAccountRosterMatch(lunaAccount, royScan);
assert.equal(badRes.mismatch, true);
assert.ok(badRes.overlapPct < 65);
assert.ok(badRes.missingHighLv.length >= 4);

// 5. Brand-new empty account never falsely warns
const emptyRes = evaluateAccountRosterMatch({ characters: [] }, royScan);
assert.equal(emptyRes.mismatch, false);

console.log('export-folder-sync.test.js: all assertions passed!');
