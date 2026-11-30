export const eventCodes = {
  capture: 1, window: 2, request: 3, attach: 4, detach: 5, nativeRect: 6, floatedRect: 7,
  touch: 8, focus: 9, unicode: 10, rollback: 11, exception: 12, power: 13,
  positionerBefore: 14, positionerAfter: 15, backdrop: 16, contract: 17, gamepad: 18, keyAudit: 19,
  rimeInit: 20, rimeStop: 21, productFallback: 22, productSubmit: 23, compositionReset: 24,
} as const;

type RecordRow = [ms: number, session: number, event: number, result: number, ...metrics: number[]];
const capacity = 512;

export function createLog(clock = () => performance.now()) {
  let enabled = false;
  let start = 0;
  let steamBuild: number | null = null;
  let count = 0;
  const rows: RecordRow[] = [];
  return {
    setEnabled(next: boolean) {
      if (!enabled && next && !count) start = clock();
      enabled = next;
    },
    get enabled() { return enabled; },
    setSteamBuild(value: unknown) {
      if (Number.isSafeInteger(value) && Number(value) > 0) steamBuild = Number(value);
    },
    record(session: number, event: keyof typeof eventCodes, result: number, metrics: number[] = []) {
      if (!enabled) return;
      rows[count % capacity] = [Math.min(2 ** 31 - 1, Math.max(0, Math.round(clock() - start))),
        session, eventCodes[event], result, ...metrics];
      count++;
    },
    snapshot() {
      const startIndex = count > capacity ? count % capacity : 0;
      return { schema: 1, steamBuild, dropped: Math.max(0, count - capacity),
        rows: [...rows.slice(startIndex), ...rows.slice(0, startIndex)].map(row => [...row]) };
    },
  };
}

export function rectNumbers(element: HTMLElement) {
  const { x, y, width, height } = element.getBoundingClientRect();
  const doc = element.ownerDocument;
  return [x, y, width, height, doc.documentElement.clientWidth, doc.documentElement.clientHeight,
    (doc.defaultView?.devicePixelRatio ?? 1) * 100].map(value => Math.round(value));
}
