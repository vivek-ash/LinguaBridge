"""Shared Sign Translator feature extraction matching docs/sign-translator/FEATURES.md.

Produces Float32 outputs identical (<= 1e-6) to frontend/src/features/sign/features.ts.
"""

from __future__ import annotations

import json
import math
from pathlib import Path
from typing import Any, Mapping, Sequence

import numpy as np

NUM_LANDMARKS = 21
COORDS_PER_LANDMARK = 3
HAND_FEATURE_COUNT = NUM_LANDMARKS * COORDS_PER_LANDMARK  # 63
NUM_HAND_SLOTS = 2  # 0 = Left, 1 = Right
LANDMARK_VECTOR_LENGTH = NUM_HAND_SLOTS * HAND_FEATURE_COUNT  # 126
PRESENCE_FLAG_COUNT = 2  # [leftPresent, rightPresent]
FRAME_FEATURE_LENGTH = LANDMARK_VECTOR_LENGTH + PRESENCE_FLAG_COUNT  # 128

WRIST_INDEX = 0
PALM_REF_INDEX = 9
PALM_FALLBACK_INDEX = 5
PALM_EPSILON = 1e-6

DEFAULT_WINDOW_SIZE = 30
DEFAULT_WINDOW_STRIDE = 4


def _read_xyz(pt: Any) -> tuple[float, float, float]:
    if isinstance(pt, Mapping):
        return float(pt["x"]), float(pt["y"]), float(pt["z"])
    if hasattr(pt, "x"):
        return float(pt.x), float(pt.y), float(pt.z)
    return float(pt[0]), float(pt[1]), float(pt[2])


def normalize_hand(landmarks: Sequence[Any], mirror: bool = False) -> np.ndarray:
    """Normalizes 21 landmarks relative to wrist (0) and 3D palm size into Float32(63)."""
    out = np.zeros(HAND_FEATURE_COUNT, dtype=np.float32)
    if len(landmarks) != NUM_LANDMARKS:
        return out

    pts = [_read_xyz(pt) for pt in landmarks]
    w0x, w0y, w0z = pts[WRIST_INDEX]
    wx = (1.0 - w0x) if mirror else w0x
    wy = w0y
    wz = w0z

    r0x, r0y, r0z = pts[PALM_REF_INDEX]
    rx = (1.0 - r0x) if mirror else r0x
    palm_size = math.hypot(rx - wx, r0y - wy, r0z - wz)

    if palm_size < PALM_EPSILON:
        f0x, f0y, f0z = pts[PALM_FALLBACK_INDEX]
        fx = (1.0 - f0x) if mirror else f0x
        fallback_size = math.hypot(fx - wx, f0y - wy, f0z - wz)
        palm_size = fallback_size if fallback_size >= PALM_EPSILON else 1.0

    inv_scale = 1.0 / palm_size
    for idx, (px, py, pz) in enumerate(pts):
        lx = (1.0 - px) if mirror else px
        base = idx * COORDS_PER_LANDMARK
        out[base] = np.float32((lx - wx) * inv_scale)
        out[base + 1] = np.float32((py - wy) * inv_scale)
        out[base + 2] = np.float32((pz - wz) * inv_scale)

    return out


def _effective_handedness(handedness: str, mirror: bool) -> str:
    if not mirror:
        return handedness
    if handedness == "Left":
        return "Right"
    if handedness == "Right":
        return "Left"
    return "Unknown"


def extract_frame_features(frame: Mapping[str, Any] | Sequence[Any], mirror: bool = False) -> np.ndarray:
    """Converts one HandFrame (`{'t', 'hands'}` or list of hands) into Float32(128)."""
    out = np.zeros(FRAME_FEATURE_LENGTH, dtype=np.float32)
    hands = frame.get("hands", []) if isinstance(frame, Mapping) else list(frame)

    left_hand: tuple[float, Sequence[Any]] | None = None
    right_hand: tuple[float, Sequence[Any]] | None = None
    unknown_hands: list[tuple[float, Sequence[Any]]] = []

    for hand in hands:
        if not hand:
            continue
        landmarks = hand.get("landmarks", []) if isinstance(hand, Mapping) else getattr(hand, "landmarks", [])
        if len(landmarks) != NUM_LANDMARKS:
            continue
        raw_side = str(
            hand.get("handedness", "Unknown") if isinstance(hand, Mapping) else getattr(hand, "handedness", "Unknown")
        )
        score = float(hand.get("score", 0.0) if isinstance(hand, Mapping) else getattr(hand, "score", 0.0))
        side = _effective_handedness(raw_side, mirror)
        if side == "Left":
            if left_hand is None or score > left_hand[0]:
                left_hand = (score, landmarks)
        elif side == "Right":
            if right_hand is None or score > right_hand[0]:
                right_hand = (score, landmarks)
        else:
            unknown_hands.append((score, landmarks))

    if unknown_hands:
        unknown_hands.sort(key=lambda item: item[0], reverse=True)
        for item in unknown_hands:
            if left_hand is None:
                left_hand = item
            elif right_hand is None:
                right_hand = item
            else:
                break

    if left_hand is not None:
        out[0:HAND_FEATURE_COUNT] = normalize_hand(left_hand[1], mirror=mirror)
        out[LANDMARK_VECTOR_LENGTH] = np.float32(1.0)

    if right_hand is not None:
        out[HAND_FEATURE_COUNT:LANDMARK_VECTOR_LENGTH] = normalize_hand(right_hand[1], mirror=mirror)
        out[LANDMARK_VECTOR_LENGTH + 1] = np.float32(1.0)

    return out


def flip_frame_features(vec: np.ndarray) -> np.ndarray:
    """Applies horizontal mirror augmentation to extracted [128] or [..., 128] features, swapping Left<->Right slots."""
    arr = np.asarray(vec, dtype=np.float32)
    if arr.shape[-1] != FRAME_FEATURE_LENGTH:
        raise ValueError(f"Expected last dim {FRAME_FEATURE_LENGTH}, got {arr.shape}")

    flipped = arr.copy()
    # Swap Left slot [0..62] <-> Right slot [63..125]
    left_copy = arr[..., :HAND_FEATURE_COUNT].copy()
    right_copy = arr[..., HAND_FEATURE_COUNT:LANDMARK_VECTOR_LENGTH].copy()
    flipped[..., :HAND_FEATURE_COUNT] = right_copy
    flipped[..., HAND_FEATURE_COUNT:LANDMARK_VECTOR_LENGTH] = left_copy

    # Mirror x-coordinates (stride 3 starting at 0 within 0..125)
    flipped[..., 0:LANDMARK_VECTOR_LENGTH:3] *= -1.0

    # Swap [leftPresent, rightPresent] flags
    flipped[..., LANDMARK_VECTOR_LENGTH] = arr[..., LANDMARK_VECTOR_LENGTH + 1]
    flipped[..., LANDMARK_VECTOR_LENGTH + 1] = arr[..., LANDMARK_VECTOR_LENGTH]
    return flipped


def build_feature_window(frames: Sequence[np.ndarray], window_size: int = DEFAULT_WINDOW_SIZE) -> np.ndarray:
    """Stacks `window_size` frame vectors into contiguous Float32 shape `(window_size, 128)`."""
    if len(frames) != window_size:
        raise ValueError(f"Expected {window_size} frames to build window, got {len(frames)}")
    stacked = np.zeros((window_size, FRAME_FEATURE_LENGTH), dtype=np.float32)
    for idx, frame_vec in enumerate(frames):
        arr = np.asarray(frame_vec, dtype=np.float32)
        if arr.shape != (FRAME_FEATURE_LENGTH,):
            raise ValueError(f"Frame {idx} has shape {arr.shape}, expected ({FRAME_FEATURE_LENGTH},)")
        stacked[idx] = arr
    return np.ascontiguousarray(stacked, dtype=np.float32)


def mediapipe_result_to_frame(result: Any, t: int = 0) -> dict[str, Any]:
    """Converts a MediaPipe Tasks HandLandmarkerResult into canonical HandFrame dict."""
    hand_landmarks_list = getattr(result, "hand_landmarks", None) or []
    handedness_list = getattr(result, "handedness", None) or []
    hands: list[dict[str, Any]] = []

    for idx, lm_seq in enumerate(hand_landmarks_list):
        side = "Unknown"
        score = 0.0
        if idx < len(handedness_list) and handedness_list[idx]:
            cat = handedness_list[idx][0]
            name = getattr(cat, "category_name", None) or getattr(cat, "categoryName", None)
            if name in ("Left", "Right"):
                side = name
            score = float(getattr(cat, "score", 0.0))

        hands.append(
            {
                "handedness": side,
                "score": score,
                "landmarks": [
                    {"x": float(pt.x), "y": float(pt.y), "z": float(pt.z)} for pt in lm_seq
                ],
            }
        )

    return {"t": int(t), "hands": hands}


def _synth_hand(seed: int, offset_x: float = 0.0, offset_y: float = 0.0, scale: float = 1.0) -> list[dict[str, float]]:
    pts: list[dict[str, float]] = []
    for i in range(NUM_LANDMARKS):
        ang = 0.17 * i + seed * 0.43
        pts.append(
            {
                "x": round(0.35 + offset_x + scale * (0.014 * i + 0.03 * math.sin(ang)), 6),
                "y": round(0.68 + offset_y - scale * (0.011 * i + 0.02 * math.cos(ang)), 6),
                "z": round(-0.02 + scale * (0.004 * math.sin(ang * 2.0)), 6),
            }
        )
    pts[0] = {"x": round(0.4 + offset_x, 6), "y": round(0.72 + offset_y, 6), "z": 0.0}
    pts[9] = {"x": round(0.43 + offset_x, 6), "y": round(0.51 + offset_y, 6), "z": round(-0.02 * scale, 6)}
    return pts


def build_golden_fixtures(real_frames: Sequence[dict[str, Any]] | None = None) -> dict[str, Any]:
    """Generates ~20 canonical + real landmark fixtures with expected Float32(128) vectors."""
    samples: list[dict[str, Any]] = []

    def add_case(name: str, frame: dict[str, Any], mirror: bool = False) -> None:
        vec = extract_frame_features(frame, mirror=mirror)
        samples.append(
            {
                "name": name,
                "mirror": mirror,
                "frame": frame,
                "expectedFeatures": [float(x) for x in vec.tolist()],
            }
        )

    # Edge and deterministic parity cases (8 cases)
    add_case("empty_no_hands", {"t": 0, "hands": []}, mirror=False)
    add_case(
        "incomplete_hand_dropped",
        {"t": 1, "hands": [{"handedness": "Left", "score": 0.99, "landmarks": _synth_hand(1)[:15]}]},
    )
    add_case(
        "single_right_hand",
        {"t": 2, "hands": [{"handedness": "Right", "score": 0.96, "landmarks": _synth_hand(2)}]},
    )
    add_case(
        "single_left_hand_mirrored",
        {"t": 3, "hands": [{"handedness": "Left", "score": 0.94, "landmarks": _synth_hand(3)}]},
        mirror=True,
    )
    add_case(
        "two_hands_both_slots",
        {
            "t": 4,
            "hands": [
                {"handedness": "Left", "score": 0.91, "landmarks": _synth_hand(4, -0.1, 0.0, 0.9)},
                {"handedness": "Right", "score": 0.95, "landmarks": _synth_hand(5, 0.12, -0.05, 1.1)},
            ],
        },
    )
    add_case(
        "two_hands_mirrored",
        {
            "t": 5,
            "hands": [
                {"handedness": "Left", "score": 0.91, "landmarks": _synth_hand(4, -0.1, 0.0, 0.9)},
                {"handedness": "Right", "score": 0.95, "landmarks": _synth_hand(5, 0.12, -0.05, 1.1)},
            ],
        },
        mirror=True,
    )
    add_case(
        "unknown_handedness_and_tiebreak",
        {
            "t": 6,
            "hands": [
                {"handedness": "Right", "score": 0.61, "landmarks": _synth_hand(6)},
                {"handedness": "Right", "score": 0.93, "landmarks": _synth_hand(7, 0.05, 0.02, 1.0)},
                {"handedness": "Unknown", "score": 0.77, "landmarks": _synth_hand(8, -0.1, 0.0, 0.85)},
            ],
        },
    )
    # Degenerate middle MCP distance -> fallback to index MCP (index 5)
    degenerate_pts = _synth_hand(9)
    degenerate_pts[9] = dict(degenerate_pts[0])
    add_case(
        "degenerate_mcp9_fallback_to_mcp5",
        {"t": 7, "hands": [{"handedness": "Right", "score": 0.88, "landmarks": degenerate_pts}]},
    )

    # Fill up to >= 20 samples using real MediaPipe captures when available, else varied synthetic hands
    extra_needed = max(12, 20 - len(samples))
    if real_frames:
        for idx, rf in enumerate(list(real_frames)[:extra_needed]):
            add_case(rf.get("name", f"real_sample_{idx}"), rf["frame"], mirror=(idx % 4 == 3))
    else:
        for idx in range(extra_needed):
            hand_list = [
                {
                    "handedness": "Right" if idx % 3 != 1 else "Left",
                    "score": round(0.75 + 0.015 * idx, 4),
                    "landmarks": _synth_hand(20 + idx, offset_x=0.02 * (idx - 5), scale=0.7 + 0.05 * idx),
                }
            ]
            if idx % 3 == 2:
                hand_list.append(
                    {
                        "handedness": "Left",
                        "score": 0.84,
                        "landmarks": _synth_hand(50 + idx, offset_x=-0.12, scale=0.9),
                    }
                )
            add_case(f"synthetic_pose_{idx}", {"t": 100 + idx, "hands": hand_list}, mirror=(idx % 4 == 3))

    return {
        "spec": "docs/sign-translator/FEATURES.md",
        "featureLength": FRAME_FEATURE_LENGTH,
        "sampleCount": len(samples),
        "samples": samples,
    }


def save_golden_fixtures(output_path: Path, real_frames: Sequence[dict[str, Any]] | None = None) -> Path:
    output_path = Path(output_path)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    payload = build_golden_fixtures(real_frames=real_frames)
    output_path.write_text(json.dumps(payload, indent=2), encoding="utf-8")
    return output_path
