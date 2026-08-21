"""Blood-report value preparation with sex-aware reference ranges."""

from __future__ import annotations

from typing import Any


# ---------------------------------------------------------------------------
# Reference ranges — optional sex-specific overrides via low_m/high_m/etc.
# ---------------------------------------------------------------------------
REFERENCE_RANGES: dict[str, dict[str, Any]] = {
    # ── Complete Blood Count ──────────────────────────────────────────
    "hemoglobin": {
        "label": "Haemoglobin",
        "unit": "g/dL",
        "category": "Complete Blood Count",
        "low": 12.0, "high": 17.5,
        "low_f": 12.0, "high_f": 15.5,
        "low_m": 13.5, "high_m": 17.5,
    },
    "wbc": {
        "label": "White Blood Cells",
        "unit": "×10⁹/L",
        "category": "Complete Blood Count",
        "low": 4.0, "high": 11.0,
    },
    "platelets": {
        "label": "Platelets",
        "unit": "×10⁹/L",
        "category": "Complete Blood Count",
        "low": 150.0, "high": 450.0,
    },
    "esr": {
        "label": "ESR",
        "unit": "mm/hr",
        "category": "Complete Blood Count",
        "low": 0.0, "high": 20.0,
        "high_f": 30.0, "high_m": 20.0,
    },
    # ── Metabolic Panel ───────────────────────────────────────────────
    "glucose": {
        "label": "Glucose (Fasting)",
        "unit": "mg/dL",
        "category": "Metabolic Panel",
        "low": 70.0, "high": 100.0,
    },
    "creatinine": {
        "label": "Creatinine",
        "unit": "mg/dL",
        "category": "Metabolic Panel",
        "low": 0.6, "high": 1.2,
        "low_f": 0.5, "high_f": 1.1,
        "low_m": 0.7, "high_m": 1.3,
    },
    "uric_acid": {
        "label": "Uric Acid",
        "unit": "mg/dL",
        "category": "Metabolic Panel",
        "low": 2.4, "high": 7.0,
        "low_f": 2.4, "high_f": 6.0,
        "low_m": 3.4, "high_m": 7.0,
    },
    "bilirubin": {
        "label": "Total Bilirubin",
        "unit": "mg/dL",
        "category": "Metabolic Panel",
        "low": 0.1, "high": 1.2,
    },
    "albumin": {
        "label": "Albumin",
        "unit": "g/dL",
        "category": "Metabolic Panel",
        "low": 3.5, "high": 5.5,
    },
    # ── Liver Function ────────────────────────────────────────────────
    "alt": {
        "label": "ALT (SGPT)",
        "unit": "U/L",
        "category": "Liver Function",
        "low": 7.0, "high": 56.0,
    },
    "ast": {
        "label": "AST (SGOT)",
        "unit": "U/L",
        "category": "Liver Function",
        "low": 10.0, "high": 40.0,
    },
    # ── Lipid Panel ───────────────────────────────────────────────────
    "cholesterol": {
        "label": "Total Cholesterol",
        "unit": "mg/dL",
        "category": "Lipid Panel",
        "low": 0.0, "high": 200.0,
    },
    "hdl": {
        "label": "HDL Cholesterol",
        "unit": "mg/dL",
        "category": "Lipid Panel",
        "low": 40.0, "high": 200.0,
    },
    "ldl": {
        "label": "LDL Cholesterol",
        "unit": "mg/dL",
        "category": "Lipid Panel",
        "low": 0.0, "high": 100.0,
    },
    # ── Endocrine & Inflammation ──────────────────────────────────────
    "tsh": {
        "label": "TSH",
        "unit": "mIU/L",
        "category": "Endocrine & Inflammation",
        "low": 0.4, "high": 4.0,
    },
    "crp": {
        "label": "CRP",
        "unit": "mg/L",
        "category": "Endocrine & Inflammation",
        "low": 0.0, "high": 10.0,
    },
}


def _sex_range(ref: dict[str, Any], sex: str) -> tuple[float, float]:
    """Return (low, high) adjusted for sex when overrides exist."""
    sex_lower = sex.strip().lower() if sex else ""
    if sex_lower in ("female", "f"):
        low = ref.get("low_f", ref["low"])
        high = ref.get("high_f", ref["high"])
    elif sex_lower in ("male", "m"):
        low = ref.get("low_m", ref["low"])
        high = ref.get("high_m", ref["high"])
    else:
        low = ref["low"]
        high = ref["high"]
    return low, high


def prepare_blood_values(
    values: dict[str, float | None],
    sex: str = "",
) -> dict[str, Any]:
    """Process submitted blood values against reference ranges.

    Returns a dict with ``"values"`` (rows for the table) and
    ``"evidence"`` (textual evidence lines for BioGPT).
    """
    rows: list[dict[str, Any]] = []
    abnormal: list[tuple[str, str, dict[str, Any], float, float, float]] = []

    for key, reference in REFERENCE_RANGES.items():
        value = values.get(key)
        low, high = _sex_range(reference, sex)

        if value is None:
            status = "Missing"
        elif value < low:
            status = "Low"
            abnormal.append((key, status, reference, value, low, high))
        elif value > high:
            status = "High"
            abnormal.append((key, status, reference, value, low, high))
        else:
            status = "Normal"

        rows.append({
            "key": key,
            "label": reference["label"],
            "value": value,
            "unit": reference["unit"],
            "range": f"{low}–{high}",
            "status": status,
            "category": reference["category"],
        })

    # Build evidence strings for BioGPT
    evidence: list[str] = []
    for _key, status, reference, value, low, high in abnormal:
        evidence.append(
            f'{reference["label"]} is {status.lower()} at {value} {reference["unit"]} '
            f"(reference range {low}–{high})."
        )

    if not evidence:
        entered = [r for r in rows if r["status"] != "Missing"]
        if entered:
            evidence.append(
                "All entered blood values are within their reference intervals."
            )
        else:
            evidence.append("No blood values were provided for analysis.")

    return {
        "values": rows,
        "evidence": evidence,
    }
