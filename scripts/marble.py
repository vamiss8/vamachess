"""Synthesize short stone contact sounds for the browser audio player."""

import base64
import math
import random
import struct

SAMPLE_RATE = 24_000

# Each impact couples a brief, irregular contact to quickly damped stone modes.
MODES = (
    (330, 0.30, 0.007),
    (820, 0.36, 0.006),
    (1680, 0.28, 0.0045),
    (2840, 0.24, 0.0038),
    (4280, 0.16, 0.0027),
)


def impact(seconds, pitch, seed):
    if seconds < 0:
        return 0
    edge = seed * math.exp(-seconds / 0.0007) * 0.48
    body = sum(
        gain * math.sin(math.tau * frequency * pitch * seconds) * math.exp(-seconds / decay)
        for frequency, gain, decay in MODES
    )
    return min(1, seconds / 0.00032) * (edge + body)


def sample(pitch, level, seed, rebound=None):
    rng = random.Random(seed)
    signal = []
    for frame in range(round(SAMPLE_RATE * 0.067)):
        time = frame / SAMPLE_RATE
        noise = rng.uniform(-1, 1)
        value = impact(time, pitch, noise)
        if rebound:
            delay, strength = rebound
            value += strength * impact(time - delay, pitch * 1.12, noise)
        signal.append(value)

    scale = level * 32767 / max(map(abs, signal))
    pcm = struct.pack(f"<{len(signal)}h", *(round(value * scale) for value in signal))
    return base64.b64encode(pcm).decode("ascii")


def marble_samples():
    return {
        "rate": SAMPLE_RATE,
        "takes": {
            "move1": sample(1, 0.68, 11),
            "move2": sample(0.94, 0.66, 29),
            "move3": sample(1.06, 0.65, 53),
            "capture": sample(0.88, 0.79, 71, rebound=(0.009, 0.64)),
        },
    }
