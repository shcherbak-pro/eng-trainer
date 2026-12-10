// The only fitting in this research: limits of the decision rule, from the fit part of the
// development data, by rules written down before the check part or the held-out set is judged.
//
//   pairMin            0, not fitted: the expected and the alternative sound together must be at least
//                      as likely as every other sound or none.
//   fitMin             per kind of reference (one word, a sentence): the lowest value on a 0.25 grid at
//                      which, with all margins at zero, no more than `unrelatedTarget` of the recordings
//                      of an unrelated word (or of another sentence) end as "expected", and no more as
//                      "alternative". Margins only make the rule stricter, so the bound holds afterwards.
//   alternativeMargin  per expected>alternative direction: the smallest margin on a 0.05 grid at which no
//                      more than `falsePositiveTarget` of the correct attempts are flagged, in each kind of
//                      reference that has at least `minimum` correct attempts (all together if none has).
//   expectedMargin     where recordings of the alternative exist (a minimal pair): the smallest margin at
//                      which no more than `falseAcceptTarget` of them end as "expected". Elsewhere there is
//                      nothing to fit it on, and it is set equal to the alternative margin.
// A direction with fewer than `minimum` correct attempts gets no margin and is never decided.
import { decide } from './decide.mjs';

export const DEFAULT_TARGETS = Object.freeze({ falsePositiveTarget: 0.01, falseAcceptTarget: 0.05, unrelatedTarget: 0.005, minimum: 100 });
const share = (rows, test) => (rows.length ? rows.filter(test).length / rows.length : 0);
const grid = (from, to, step) => Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => Math.round((from + i * step) * 1000) / 1000);

export function fitLimits(rows, targets = DEFAULT_TARGETS) {
  const fit = rows.filter(row => row.part === 'fit');
  const limits = { pairMin: 0, fitMin: {}, margins: {}, targets: { ...targets }, basis: { fitMin: {}, margins: {} } };

  for (const material of ['word', 'sentence']) {
    const unrelated = fit.filter(row => row.material === material && (row.role === 'unrelated' || row.role === 'wrong-sentence'));
    let chosen = null, at = null;
    for (const value of grid(-12, 0, 0.25)) {
      const outcomes = unrelated.map(row => decide(row.m, row.signal, { fitMin: value, pairMin: 0, expectedMargin: 0, alternativeMargin: 0 }).outcome);
      const expected = share(outcomes, o => o === 'expected'), alternative = share(outcomes, o => o === 'alternative');
      if (expected <= targets.unrelatedTarget && alternative <= targets.unrelatedTarget) { chosen = value; at = { expected, alternative }; break; }
    }
    limits.fitMin[material] = unrelated.length >= targets.minimum ? chosen ?? 0 : null;
    limits.basis.fitMin[material] = { unrelatedAttempts: unrelated.length, atZeroMargins: at };
  }

  const directions = [...new Set(fit.filter(row => row.role === 'correct').map(row => row.direction))].sort();
  for (const direction of directions) {
    const guards = row => ({ fitMin: limits.fitMin[row.material] ?? Infinity, pairMin: limits.pairMin });
    const outcome = (row, expectedMargin, alternativeMargin) => decide(row.m, row.signal, { ...guards(row), expectedMargin, alternativeMargin }).outcome;
    const correct = fit.filter(row => row.direction === direction && row.role === 'correct');
    const substitution = fit.filter(row => row.direction === direction && row.role === 'substitution');
    const strata = ['word', 'sentence'].map(material => correct.filter(row => row.material === material)).filter(list => list.length >= targets.minimum);
    const groups = strata.length ? strata : correct.length >= targets.minimum ? [correct] : [];
    let alternativeMargin = null, expectedMargin = null;
    if (groups.length) {
      alternativeMargin = grid(0, 40, 0.05).find(margin => groups.every(list => share(list, row => outcome(row, Infinity, margin) === 'alternative') <= targets.falsePositiveTarget)) ?? null;
      if (alternativeMargin !== null) {
        expectedMargin = substitution.length >= targets.minimum
          ? grid(0, 40, 0.05).find(margin => share(substitution, row => outcome(row, margin, Infinity) === 'expected') <= targets.falseAcceptTarget) ?? null
          : alternativeMargin;
      }
    }
    limits.margins[direction] = { alternativeMargin, expectedMargin };
    limits.basis.margins[direction] = {
      contrast: correct[0]?.contrast, correctAttempts: { word: correct.filter(row => row.material === 'word').length, sentence: correct.filter(row => row.material === 'sentence').length },
      substitutionAttempts: substitution.length, expectedMarginFrom: substitution.length >= targets.minimum ? 'recordings of the alternative' : 'set equal to the alternative margin'
    };
  }
  return limits;
}

/** The limits that apply to one attempt. A missing limit means: never decided. */
export function limitsFor(limits, row) {
  const margins = limits.margins[row.direction] ?? {};
  return {
    fitMin: limits.fitMin[row.material] ?? Infinity, pairMin: limits.pairMin,
    expectedMargin: margins.expectedMargin ?? Infinity, alternativeMargin: margins.alternativeMargin ?? Infinity
  };
}
