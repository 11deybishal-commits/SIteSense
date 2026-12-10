from datetime import date
from app.services.construction_logic import (
    calculate_material_stock,
    calculate_risk_score,
    calculate_schedule_variance,
    validate_schedule_dependencies,
)


def test_schedule_variance_actual_and_estimated():
    # Actual finish 5 days late
    var, is_est = calculate_schedule_variance(date(2026, 5, 1), date(2026, 5, 6))
    assert var == 5
    assert is_est is False

    # No actual finish -> estimated against reference date
    var2, is_est2 = calculate_schedule_variance(date(2026, 5, 10), None, reference_date=date(2026, 5, 8))
    assert var2 == -2
    assert is_est2 is True


def test_dependency_validation_and_cycle_detection():
    # Valid DAG
    errs = validate_schedule_dependencies(["M1", "M2", "M3"], [("M2", "M1"), ("M3", "M2")])
    assert errs == []

    # Cycle
    errs_cycle = validate_schedule_dependencies(["M1", "M2"], [("M1", "M2"), ("M2", "M1")])
    assert any("Circular dependency" in e for e in errs_cycle)

    # Missing predecessor
    errs_missing = validate_schedule_dependencies(["M1"], [("M1", "M99")])
    assert any("missing predecessor" in e for e in errs_missing)


def test_risk_score_deterministic_factors():
    score, severity, factors = calculate_risk_score(
        days_late=10,
        blocked_predecessors_count=2,
        material_shortage_ratio=0.5,
        unresolved_observations_count=2,
        safety_quality_urgency_level=2,
    )
    # 30 + 20 + 10 + 10 + 10 = 80 -> critical
    assert score == 80
    assert severity == "critical"
    assert len(factors) == 5

    low_score, low_sev, _ = calculate_risk_score()
    assert low_score == 0
    assert low_sev == "low"


def test_material_stock_and_data_gap():
    res = calculate_material_stock(500.0, 180.0, 120.0, 110.0)
    assert res["available_stock"] == 190.0
    assert res["shortage_quantity"] == 310.0
    assert res["status"] == "shortage"

    gap = calculate_material_stock(500.0, None, 100.0, 50.0)
    assert gap["status"] == "data_gap"
