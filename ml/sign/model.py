"""PyTorch model architectures for Sign Translator (SLICE M3).

Supports both static single-frame landmarks (MLP with LayerNorm & Dropout)
and temporal landmark sequences (Conv1D stem + 2-layer BiGRU + attention pooling),
both strictly under 2 million parameters.
"""

from __future__ import annotations

from typing import Literal

import torch
import torch.nn as nn

from ml.sign.features import FRAME_FEATURE_LENGTH

MAX_MODEL_PARAMS = 2_000_000


class StaticSignMLP(nn.Module):
    """Lightweight regularized MLP for single-frame 128-dim hand landmarks (T=1 or latest frame)."""

    def __init__(
        self,
        num_classes: int,
        input_dim: int = FRAME_FEATURE_LENGTH,
        hidden_dim: int = 256,
        dropout: float = 0.25,
    ) -> None:
        super().__init__()
        self.input_dim = input_dim
        self.num_classes = num_classes

        self.stem = nn.Sequential(
            nn.Linear(input_dim, hidden_dim),
            nn.LayerNorm(hidden_dim),
            nn.GELU(),
            nn.Dropout(dropout),
        )
        self.res_block = nn.Sequential(
            nn.Linear(hidden_dim, hidden_dim),
            nn.LayerNorm(hidden_dim),
            nn.GELU(),
            nn.Dropout(dropout),
        )
        mid_dim = max(64, hidden_dim // 2)
        self.head = nn.Sequential(
            nn.Linear(hidden_dim, mid_dim),
            nn.LayerNorm(mid_dim),
            nn.GELU(),
            nn.Dropout(max(0.1, dropout * 0.6)),
            nn.Linear(mid_dim, num_classes),
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        # Accept [B, 128] or [B, T, 128] (takes last frame cleanly for ONNX compatibility)
        if x.dim() == 3:
            x = x[:, -1, :]
        h = self.stem(x)
        h = h + self.res_block(h)
        return self.head(h)


class SequenceSignBiGRU(nn.Module):
    """Conv1D stem + 2-layer BiGRU(128) + attention pooling for temporal sign sequences [B, T, 128]."""

    def __init__(
        self,
        num_classes: int,
        input_dim: int = FRAME_FEATURE_LENGTH,
        conv_dim: int = 128,
        gru_hidden: int = 128,
        dropout: float = 0.25,
    ) -> None:
        super().__init__()
        self.input_dim = input_dim
        self.num_classes = num_classes

        self.conv_proj = nn.Conv1d(input_dim, conv_dim, kernel_size=3, padding=1)
        self.conv_norm = nn.LayerNorm(conv_dim)
        self.conv_act = nn.GELU()
        self.conv_drop = nn.Dropout(dropout)

        self.gru = nn.GRU(
            input_size=conv_dim,
            hidden_size=gru_hidden,
            num_layers=2,
            batch_first=True,
            bidirectional=True,
            dropout=dropout,
        )
        attn_in = gru_hidden * 2
        self.attn_proj = nn.Linear(attn_in, 1)
        self.head = nn.Sequential(
            nn.LayerNorm(attn_in),
            nn.Dropout(dropout),
            nn.Linear(attn_in, num_classes),
        )

    def forward(self, x: torch.Tensor) -> torch.Tensor:
        if x.dim() == 2:
            x = x.unsqueeze(1)
        # [B, T, F] -> [B, F, T] -> [B, conv_dim, T] -> [B, T, conv_dim]
        h = self.conv_proj(x.transpose(1, 2)).transpose(1, 2)
        h = self.conv_drop(self.conv_act(self.conv_norm(h)))
        gru_out, _ = self.gru(h)
        weights = torch.softmax(self.attn_proj(gru_out), dim=1)
        pooled = torch.sum(gru_out * weights, dim=1)
        return self.head(pooled)


def count_parameters(model: nn.Module) -> int:
    return sum(p.numel() for p in model.parameters() if p.requires_grad)


def build_sign_model(
    mode: Literal["static", "sequence"],
    num_classes: int,
    input_dim: int = FRAME_FEATURE_LENGTH,
    hidden_dim: int = 256,
    dropout: float = 0.25,
) -> nn.Module:
    """Builds the requested architecture and enforces the < 2M parameter budget."""
    if mode == "static":
        model: nn.Module = StaticSignMLP(
            num_classes=num_classes,
            input_dim=input_dim,
            hidden_dim=hidden_dim,
            dropout=dropout,
        )
    elif mode == "sequence":
        model = SequenceSignBiGRU(
            num_classes=num_classes,
            input_dim=input_dim,
            conv_dim=128,
            gru_hidden=128,
            dropout=dropout,
        )
    else:
        raise ValueError(f"Unsupported model mode: {mode}")

    n_params = count_parameters(model)
    if n_params >= MAX_MODEL_PARAMS:
        raise ValueError(f"Model parameter count {n_params} exceeds budget {MAX_MODEL_PARAMS}")
    return model
