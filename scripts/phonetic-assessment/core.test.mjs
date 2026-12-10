import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prepare, parseWav, decode, logSoftmax, editAlignment, analyze, alignCTC, compare, mapPhone } from './core.mjs';
const vocab = { '<pad>': 0, 'ʃ': 1, 'ɪ': 2, 'p': 3, 'iː': 4, 'θ': 5, 's': 6 };
const frames = ids => Float32Array.from(ids.flatMap(id => Object.keys(vocab).map((_, i) => i === id ? 8 : -8)));
test('CTC collapses repetitions before removing blanks and preserves distinct vowels', () => {
  const a = decode(logSoftmax(frames([1,1,0,2,2,0,3,0,3]), 7), vocab);
  assert.deepEqual(a.phones, ['ʃ','ɪ','p','p']);
  assert.deepEqual(mapPhone('ɛ'), ['e']);
  assert.equal(mapPhone('ᵻ'), null);
  assert.equal(mapPhone('ɐ'), null);
});
test('expected phones cannot change the independently decoded acoustic sequence', () => {
  const logits = frames([0,1,0,2,0,3,0]);
  const a = analyze(logits, [1,7,7], vocab, [['ʃ','ɪ','p']]);
  const b = analyze(logits, [1,7,7], vocab, [['ʃ','iː','p']]);
  assert.deepEqual(a.recognition, b.recognition);
  assert.equal(b.comparison.operations[1].type, 'substitution');
  assert.equal(b.alignment.status, 'aligned-not-verified');
  assert.ok(b.alignment.phones[1].meanLogMargin < 0);
});
test('omission, insertion, and acceptable variants are represented', () => {
  assert.equal(editAlignment(['b','æ','d'], ['b','æ']).operations.at(-1).type, 'omission');
  assert.equal(editAlignment(['s','ɪ','p'], ['s','t','ɪ','p']).operations[1].type, 'insertion');
  assert.equal(compare({ status: 'observed', phones: ['b','æ','θ'] }, [['b','ɑː','θ'],['b','æ','θ']]).distance, 0);
  assert.equal(compare({ status: 'observed', phones: ['b'] }, [['unsupported']]).status, 'unsupported-reference');
});
test('silence, DC, noise-like PCM, malformed WAV, non-finite PCM and impossible CTC abstain or reject', () => {
  assert.equal(prepare(new Float32Array(16000)).status, 'abstained');
  assert.equal(prepare(new Float32Array(16000).fill(.3)).status, 'abstained');
  assert.equal(prepare(Float32Array.from({ length:16000 }, (_, i) => i % 2 ? .1 : -.1)).reason, 'noise-like-input');
  assert.equal(prepare(new Float32Array(16000).fill(NaN)).status, 'unsupported');
  assert.throws(() => parseWav(new Uint8Array(44)), /Unsupported/);
  assert.equal(alignCTC(logSoftmax(frames([1]),7),7,[1,1]).status,'impossible-alignment');
  assert.equal(decode(logSoftmax(frames([0,0]),7),vocab).status,'abstained');
});
test('uncertainty and unmapped tokens are never silently deleted', () => {
  const a = analyze(new Float32Array([0, .1]), [1,1,2], { '<pad>':0, 'ɐ':1 });
  assert.equal(a.recognition.status, 'unsupported-vocabulary');
  assert.deepEqual(a.recognition.phones, ['?ɐ']);
  assert.throws(() => analyze(new Float32Array([NaN,0]),[1,1,2],{'<pad>':0,'s':1}), /Non-finite/);
});
test('invalid reference does not crash or change acoustic recognition', () => {
  const a=analyze(frames([1,2,3]),[1,3,7],vocab,['ship']);
  assert.equal(a.comparison.status,'unsupported-reference');
  assert.equal(a.alignment.status,'unsupported-reference');
  assert.deepEqual(a.recognition.phones,['ʃ','ɪ','p']);
});
test('CTC Viterbi target frames agree with exhaustive path search on a tiny repeated-label case', () => {
  const width=3,T=5,target=[1,1],logits=Float32Array.from([1,4,0, 3,1,0, 0,2,1, 2,0,1, 0,4,2]);
  const lp=logSoftmax(logits,width),paths=[];
  for(let n=0;n<width**T;n++){
    let x=n;const path=[];for(let t=0;t<T;t++){path.push(x%width);x=Math.floor(x/width);}
    const collapsed=path.filter((v,i)=>v!==0&&(i===0||path[i-1]!==v));
    if(JSON.stringify(collapsed)===JSON.stringify(target))paths.push({path,score:path.reduce((s,v,t)=>s+lp[t*width+v],0)});
  }
  paths.sort((a,b)=>b.score-a.score);
  const result=alignCTC(lp,width,target);
  const alignedFrames=result.phones.flatMap(p=>Array.from({length:p.frameEnd-p.frameStart},(_,i)=>p.frameStart+i));
  const chosen=Array.from({length:T},(_,i)=>alignedFrames.includes(i)?1:0);
  const chosenScore=chosen.reduce((s,v,t)=>s+lp[t*width+v],0);
  // Several tied optimal paths are legitimate; compare objective values, not tie-breaking.
  assert.ok(Math.abs(chosenScore-paths[0].score)<1e-6);
  assert.deepEqual(chosen.filter((v,i)=>v!==0&&(i===0||chosen[i-1]!==v)),target);
});
