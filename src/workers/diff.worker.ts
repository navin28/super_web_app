import { createTwoFilesPatch, diffLines, diffWordsWithSpace } from 'diff';

export interface WordSegment {
  text: string;
  changed: boolean;
}

export interface SideBySideRow {
  type: 'equal' | 'removed' | 'added' | 'modified';
  leftLineNo: number | null;
  rightLineNo: number | null;
  leftText: string;
  rightText: string;
  leftSegments?: WordSegment[];
  rightSegments?: WordSegment[];
}

export interface UnifiedRow {
  type: 'equal' | 'removed' | 'added';
  oldLineNo: number | null;
  newLineNo: number | null;
  text: string;
  segments?: WordSegment[];
}

export interface DiffRequest {
  id: number;
  original: string;
  modified: string;
  ignoreWhitespace: boolean;
  wordLevel: boolean;
}

export interface DiffResponse {
  id: number;
  sideBySide: SideBySideRow[];
  unified: UnifiedRow[];
  patch: string;
  addedLines: number;
  removedLines: number;
  unchangedLines: number;
  durationMs: number;
}

function splitChangeLines(value: string): string[] {
  const lines = value.split('\n');
  if (lines.length > 0 && lines[lines.length - 1] === '') {
    lines.pop();
  }
  return lines;
}

function computeWordSegments(
  leftLine: string,
  rightLine: string
): { leftSegments: WordSegment[]; rightSegments: WordSegment[] } {
  const parts = diffWordsWithSpace(leftLine, rightLine);
  const leftSegments: WordSegment[] = [];
  const rightSegments: WordSegment[] = [];

  for (const part of parts) {
    if (part.removed) {
      leftSegments.push({ text: part.value, changed: true });
    } else if (part.added) {
      rightSegments.push({ text: part.value, changed: true });
    } else {
      leftSegments.push({ text: part.value, changed: false });
      rightSegments.push({ text: part.value, changed: false });
    }
  }

  return { leftSegments, rightSegments };
}

self.onmessage = (event: MessageEvent<DiffRequest>) => {
  const { id, original, modified, ignoreWhitespace, wordLevel } = event.data;
  const start = performance.now();

  const changes = diffLines(original, modified, { ignoreWhitespace });
  const sideBySide: SideBySideRow[] = [];
  const unified: UnifiedRow[] = [];

  let leftNo = 1;
  let rightNo = 1;
  let addedLines = 0;
  let removedLines = 0;
  let unchangedLines = 0;

  for (let i = 0; i < changes.length; i++) {
    const change = changes[i];
    const next = changes[i + 1];

    // Pair consecutive removed + added blocks so modified lines align cleanly
    if (change.removed && next?.added) {
      const remLines = splitChangeLines(change.value);
      const addLines = splitChangeLines(next.value);
      const maxLen = Math.max(remLines.length, addLines.length);

      const remUnified: UnifiedRow[] = [];
      const addUnified: UnifiedRow[] = [];

      for (let k = 0; k < maxLen; k++) {
        const lText = remLines[k];
        const rText = addLines[k];

        if (lText !== undefined && rText !== undefined) {
          removedLines++;
          addedLines++;
          const segs = wordLevel ? computeWordSegments(lText, rText) : undefined;
          sideBySide.push({
            type: 'modified',
            leftLineNo: leftNo,
            rightLineNo: rightNo,
            leftText: lText,
            rightText: rText,
            leftSegments: segs?.leftSegments,
            rightSegments: segs?.rightSegments,
          });
          remUnified.push({
            type: 'removed',
            oldLineNo: leftNo,
            newLineNo: null,
            text: lText,
            segments: segs?.leftSegments,
          });
          addUnified.push({
            type: 'added',
            oldLineNo: null,
            newLineNo: rightNo,
            text: rText,
            segments: segs?.rightSegments,
          });
          leftNo++;
          rightNo++;
        } else if (lText !== undefined) {
          removedLines++;
          sideBySide.push({
            type: 'removed',
            leftLineNo: leftNo,
            rightLineNo: null,
            leftText: lText,
            rightText: '',
          });
          remUnified.push({
            type: 'removed',
            oldLineNo: leftNo,
            newLineNo: null,
            text: lText,
          });
          leftNo++;
        } else if (rText !== undefined) {
          addedLines++;
          sideBySide.push({
            type: 'added',
            leftLineNo: null,
            rightLineNo: rightNo,
            leftText: '',
            rightText: rText,
          });
          addUnified.push({
            type: 'added',
            oldLineNo: null,
            newLineNo: rightNo,
            text: rText,
          });
          rightNo++;
        }
      }

      unified.push(...remUnified, ...addUnified);
      i++; // Skip paired added change
      continue;
    }

    const lines = splitChangeLines(change.value);

    if (change.removed) {
      for (const line of lines) {
        removedLines++;
        sideBySide.push({
          type: 'removed',
          leftLineNo: leftNo,
          rightLineNo: null,
          leftText: line,
          rightText: '',
        });
        unified.push({
          type: 'removed',
          oldLineNo: leftNo,
          newLineNo: null,
          text: line,
        });
        leftNo++;
      }
    } else if (change.added) {
      for (const line of lines) {
        addedLines++;
        sideBySide.push({
          type: 'added',
          leftLineNo: null,
          rightLineNo: rightNo,
          leftText: '',
          rightText: line,
        });
        unified.push({
          type: 'added',
          oldLineNo: null,
          newLineNo: rightNo,
          text: line,
        });
        rightNo++;
      }
    } else {
      for (const line of lines) {
        unchangedLines++;
        sideBySide.push({
          type: 'equal',
          leftLineNo: leftNo,
          rightLineNo: rightNo,
          leftText: line,
          rightText: line,
        });
        unified.push({
          type: 'equal',
          oldLineNo: leftNo,
          newLineNo: rightNo,
          text: line,
        });
        leftNo++;
        rightNo++;
      }
    }
  }

  const patch = createTwoFilesPatch('original.ts', 'modified.ts', original, modified, '', '', {
    context: 3,
  });

  const response: DiffResponse = {
    id,
    sideBySide,
    unified,
    patch,
    addedLines,
    removedLines,
    unchangedLines,
    durationMs: Number((performance.now() - start).toFixed(1)),
  };

  self.postMessage(response);
};
