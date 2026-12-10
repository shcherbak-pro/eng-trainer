# Reference features for arm B, computed by the publisher's own filterbank layer.
#
# The ZIPA inference code calls lhotse:  Fbank(FbankConfig(num_filters=80, dither=0.0, snip_edges=False)).
# That extractor is a thin wrapper around lhotse.features.kaldi.layers.Wav2LogFilterBank.
# This script loads that pinned source file itself (layers.py needs only torch and numpy;
# its one import from lhotse.utils is replaced by the two values it takes from there) and
# writes the features of each WAV as raw little-endian float32, frames x 80.
#
#   python fbank.reference.py <layers.py> <out-dir> <wav> [<wav> ...]
import importlib.util, struct, sys, types, wave
from pathlib import Path

import numpy as np
import torch

layers_path, out_dir, wavs = sys.argv[1], Path(sys.argv[2]), sys.argv[3:]
utils = types.ModuleType("lhotse.utils")
utils.EPSILON = 1e-10          # lhotse.utils.EPSILON
utils.Seconds = float          # lhotse.utils.Seconds
sys.modules["lhotse"] = types.ModuleType("lhotse")
sys.modules["lhotse.utils"] = utils
spec = importlib.util.spec_from_file_location("lhotse_kaldi_layers", layers_path)
layers = importlib.util.module_from_spec(spec)
spec.loader.exec_module(layers)

# FbankConfig defaults with the three values the publisher sets (extractors.py, class FbankConfig).
extractor = layers.Wav2LogFilterBank(
    sampling_rate=16000, frame_length=0.025, frame_shift=0.01, round_to_power_of_two=True,
    remove_dc_offset=True, preemph_coeff=0.97, window_type="povey", dither=0.0, snip_edges=False,
    energy_floor=utils.EPSILON, raw_energy=True, use_energy=False, use_fft_mag=False,
    low_freq=20.0, high_freq=-400.0, num_filters=80, norm_filters=False,
    torchaudio_compatible_mel_scale=True,
).eval()

out_dir.mkdir(parents=True, exist_ok=True)
for path in wavs:
    with wave.open(path, "rb") as f:
        assert f.getframerate() == 16000 and f.getnchannels() == 1 and f.getsampwidth() == 2, path
        pcm = np.frombuffer(f.readframes(f.getnframes()), dtype="<i2")
    audio = torch.from_numpy(pcm.astype(np.float64) / 32768.0).float().unsqueeze(0)  # as soundfile + .float()
    with torch.no_grad():
        features = extractor(audio)[0].numpy().astype("<f4")
    target = out_dir / (Path(path).stem + ".fbank.f32")
    target.write_bytes(struct.pack("<II", *features.shape) + features.tobytes())
    print(Path(path).name, features.shape[0], features.shape[1])
print("torch", torch.__version__, "numpy", np.__version__)
