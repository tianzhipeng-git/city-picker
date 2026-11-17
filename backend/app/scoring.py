"""Shared, missing-aware scoring for both ingestion and queries."""
import math

DEFAULT_W = {"w_winter": .30, "w_summer": .30, "w_comfort": .25, "w_scale": .15}
SCORE_COLUMNS = dict(zip(DEFAULT_W, ("score_winter", "score_summer", "score_comfort", "score_scale")))


def normalize_weights(weights):
    if any(not math.isfinite(v) or v < 0 for v in weights.values()):
        raise ValueError("权重必须是有限非负数")
    total = sum(weights.values())
    if total <= 0 or not math.isfinite(total):
        raise ValueError("至少保留一个正权重，且权重总和必须有限")
    return {k: v / total for k, v in weights.items()}


def weighted_expr(weights):
    weights = normalize_weights(weights)
    numerator, denominator = [], []
    for key, col in SCORE_COLUMNS.items():
        w = weights[key]
        if w:
            numerator.append(f"{w!r} * COALESCE({col},0)")
            denominator.append(f"CASE WHEN {col} IS NOT NULL THEN {w!r} ELSE 0 END")
    return f"ROUND(({' + '.join(numerator)}) / NULLIF(({' + '.join(denominator)}),0),1)"
