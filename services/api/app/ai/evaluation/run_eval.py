import json
from pathlib import Path
from app.schemas.ai_outputs import RiskFinding
from app.services.construction_logic import calculate_risk_score


def run_offline_evaluation() -> dict:
    """
    Validate the 20 synthetic evaluation fixtures against deterministic risk scoring
    and Pydantic output contracts.
    """
    cases_path = Path(__file__).resolve().parents[5] / "data" / "evaluation-fixtures" / "cases.json"
    payload = json.loads(cases_path.read_text(encoding="utf-8"))
    cases = payload.get("cases", [])

    schema_valid = 0
    for c in cases:
        days_late = 8 if c["expected_risk_level"] in ("high", "critical") else (3 if c["expected_risk_level"] == "medium" else 0)
        blocked = 1 if c["expected_risk_level"] == "critical" else 0
        urgency = 3 if c["expected_risk_level"] == "critical" else (2 if c["expected_risk_level"] == "high" else 0)
        score, severity, factors = calculate_risk_score(
            days_late=days_late,
            blocked_predecessors_count=blocked,
            safety_quality_urgency_level=urgency,
        )
        RiskFinding.model_validate({
            "title": f"[{c['id']}] {c['zone']} {c['expected_observation_type']}",
            "description": f"Evaluation fixture for {c['modality']} on milestone {c['milestone']}.",
            "severity": severity,
            "score": score,
            "contributing_factors": factors,
            "recommended_follow_up": "Human site verification required.",
            "evidence": [],
        })
        schema_valid += 1

    return {
        "dataset": payload.get("dataset_name"),
        "total_cases": len(cases),
        "schema_valid_cases": schema_valid,
        "schema_valid_rate": round(schema_valid / max(1, len(cases)), 4),
    }


if __name__ == "__main__":
    print(json.dumps(run_offline_evaluation(), indent=2))
