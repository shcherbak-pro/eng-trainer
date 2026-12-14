import { expect, it } from 'vitest';
import { MODEL, PINNED_FILES } from './models/pinned';
import { downloadSource, DownloadNotOffered } from './recognition/localMl';

it('constructs only the approved five model locations and exact emitted runtime', () => {
  const origin = 'https://shcherbak-pro.github.io';
  const root = origin + '/eng-trainer/';
  const page = new URL(root + '#pronunciation');
  const wasm = '/eng-trainer/assets/ort-wasm-simd-threaded-qh98TCA_.wasm';
  expect(PINNED_FILES.map(file => downloadSource(page, file, wasm))).toEqual([
    ...['config.json', 'preprocessor_config.json', 'tokenizer.json', 'onnx/encoder_model_quantized.onnx',
      'onnx/decoder_model_merged_quantized.onnx'].map(path => root + 'models/' + MODEL.id + '/' + path),
    origin + wasm
  ]);
  for (const path of ['v1/', 'v2/', 'v3/', 'other/', 'index.html/foo']) {
    expect(() => downloadSource(new URL(root + path), PINNED_FILES[0], wasm)).toThrow(DownloadNotOffered);
  }
  const runtime = PINNED_FILES.find(file => file.kind === 'runtime')!;
  for (const path of [wasm + '?test', wasm + '#a', wasm + '.js', '/other.wasm', '//elsewhere.invalid' + wasm]) {
    expect(() => downloadSource(page, runtime, path)).toThrow(DownloadNotOffered);
  }
  expect(() => downloadSource(page, { ...PINNED_FILES[0], path: '../other' }, wasm)).toThrow(DownloadNotOffered);
});
