// 저장값. 손상됐거나 모르는 값은 버리고 초기값으로 되돌린다.
import { ID_PATTERN } from './data.js';

const keyOf = (version) => (version === 'blender' ? 'monstercrane.blender.v1' : 'monstercrane.v1');
const count = (v) => (Number.isSafeInteger(v) && v >= 0 ? v : 0);

export function parseSave(text) {
  let raw;
  try { raw = JSON.parse(text); } catch { /* 손상된 값 → 초기값 */ }
  raw = raw && typeof raw === 'object' ? raw : {};
  const found = {};
  // 지금 없거나 꺼진 몬스터의 기록도 남겨 둔다. 다시 켜면 그대로 이어진다
  for (const [id, v] of Object.entries(raw.found ?? {})) if (ID_PATTERN.test(id) && count(v)) found[id] = v;
  return { score: count(raw.score), found, music: raw.music !== false, sfx: raw.sfx !== false, seenHelp: raw.seenHelp === true };
}

export function load(version) {
  try { return parseSave(localStorage.getItem(keyOf(version))); } catch { return parseSave(null); } // 저장소가 막힌 브라우저
}
export function store(save, version) {
  try { localStorage.setItem(keyOf(version), JSON.stringify(save)); } catch { /* 저장이 막혀도 게임은 계속된다 */ }
}
