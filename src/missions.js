// Missions: a table can hold a short list of goals the creator picks. Every
// qualifying hit during play advances a mission, and finishing them all wins
// the jackpot.

export const MISSION_KINDS = [
  { id: 'any', label: 'ANY SCORE' },
  { id: 'bumper', label: 'BUMPERS' },
  { id: 'sling', label: 'SLINGSHOTS' },
  { id: 'target', label: 'DROP TARGETS' },
  { id: 'spinner', label: 'SPINNERS' },
  { id: 'rollover', label: 'ROLLOVERS' },
  { id: 'loop', label: 'LOOP RAMPS' },
  { id: 'crane', label: 'MAGNET CRANE' }
];

export const MAX_MISSIONS = 5;
export const JACKPOT_BONUS = 5000;

export function normalizeMissions(list) {
  if (!Array.isArray(list)) return [];
  return list
    .filter((m) => m && MISSION_KINDS.some((k) => k.id === m.kind))
    .slice(0, MAX_MISSIONS)
    .map((m) => ({
      kind: m.kind,
      count: Math.max(1, Math.min(99, Math.round(Number(m.count) || 1)))
    }));
}

export function missionLabel(m) {
  const k = MISSION_KINDS.find((x) => x.id === m.kind);
  return k ? k.label : 'MISSION';
}

export function nextMissionKind(id, dir = 1) {
  const i = MISSION_KINDS.findIndex((k) => k.id === id);
  const n = MISSION_KINDS.length;
  return MISSION_KINDS[(i + dir + n) % n].id;
}
