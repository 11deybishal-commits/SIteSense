from dataclasses import dataclass
from datetime import date
from typing import Iterable


@dataclass(frozen=True)
class RiskWeights:
    schedule_lateness_max: int = 30
    dependency_blockage_max: int = 20
    material_shortage_max: int = 20
    repeated_observation_max: int = 15
    safety_quality_urgency_max: int = 15


def calculate_schedule_variance(
    planned_finish: date | None,
    actual_finish: date | None,
    reference_date: date | None = None,
) -> tuple[int | None, bool]:
    """
    Calculate finish variance in days:
      finish_variance_days = actual_or_today_date - planned_finish_date
    Positive means behind schedule; negative/zero means on or ahead of schedule.
    Returns (variance_days, is_estimate).
    """
    if planned_finish is None:
        return None, False
    if actual_finish is not None:
        return (actual_finish - planned_finish).days, False
    ref = reference_date or date.today()
    return (ref - planned_finish).days, True


def validate_schedule_dependencies(
    task_codes: Iterable[str],
    edges: Iterable[tuple[str, str]],
) -> list[str]:
    """
    Validate milestone dependencies:
    - Check for missing predecessor references
    - Check for self-loops
    - Check for cycles via DFS
    edges are (task_code, predecessor_code).
    Returns list of human-readable error strings (empty if valid).
    """
    codes = set(task_codes)
    errors: list[str] = []
    adj: dict[str, list[str]] = {c: [] for c in codes}

    for task, pred in edges:
        if task not in codes:
            errors.append(f"Unknown task code '{task}' in dependency")
            continue
        if pred not in codes:
            errors.append(f"Task '{task}' references missing predecessor '{pred}'")
            continue
        if task == pred:
            errors.append(f"Task '{task}' cannot depend on itself")
            continue
        adj[task].append(pred)

    # Cycle detection: 0=unvisited, 1=visiting, 2=visited
    state: dict[str, int] = {c: 0 for c in codes}

    def dfs(node: str, path: list[str]) -> bool:
        state[node] = 1
        for nxt in adj.get(node, []):
            if state[nxt] == 1:
                cycle_path = " -> ".join(path + [nxt])
                errors.append(f"Circular dependency detected: {cycle_path}")
                return True
            if state[nxt] == 0:
                if dfs(nxt, path + [nxt]):
                    return True
        state[node] = 2
        return False

    for c in codes:
        if state[c] == 0:
            dfs(c, [c])

    return errors


def calculate_risk_score(
    *,
    days_late: int = 0,
    blocked_predecessors_count: int = 0,
    material_shortage_ratio: float = 0.0,
    unresolved_observations_count: int = 0,
    safety_quality_urgency_level: int = 0,  # 0=none, 1=low, 2=medium, 3=high
    weights: RiskWeights = RiskWeights(),
) -> tuple[int, str, list[str]]:
    """
    Deterministic, explainable 0-100 risk score.
    Returns (score, severity, contributing_factors).
    """
    factors: list[str] = []

    # 1. Schedule lateness (0..30)
    if days_late <= 0:
        sched_pts = 0
    elif days_late <= 3:
        sched_pts = 10
    elif days_late <= 7:
        sched_pts = 20
    else:
        sched_pts = weights.schedule_lateness_max
    if sched_pts > 0:
        factors.append(f"Schedule variance: {days_late} day(s) behind planned finish (+{sched_pts} pts)")

    # 2. Dependency / predecessor blockage (0..20)
    dep_pts = min(weights.dependency_blockage_max, blocked_predecessors_count * 10)
    if dep_pts > 0:
        factors.append(f"Predecessor blockage: {blocked_predecessors_count} incomplete predecessor(s) (+{dep_pts} pts)")

    # 3. Material availability issue (0..20)
    clamped_ratio = max(0.0, min(1.0, material_shortage_ratio))
    mat_pts = round(clamped_ratio * weights.material_shortage_max)
    if mat_pts > 0:
        factors.append(f"Material shortage signal: {int(clamped_ratio * 100)}% shortfall (+{mat_pts} pts)")

    # 4. Repeated unresolved site observations (0..15)
    obs_pts = min(weights.repeated_observation_max, unresolved_observations_count * 5)
    if obs_pts > 0:
        factors.append(f"Unresolved site observations: {unresolved_observations_count} open item(s) (+{obs_pts} pts)")

    # 5. Safety / quality follow-up urgency (0..15)
    safety_map = {0: 0, 1: 5, 2: 10, 3: weights.safety_quality_urgency_max}
    safety_pts = safety_map.get(max(0, min(3, safety_quality_urgency_level)), 0)
    if safety_pts > 0:
        factors.append(f"Safety/quality follow-up urgency level {safety_quality_urgency_level} (+{safety_pts} pts)")

    total = min(100, sched_pts + dep_pts + mat_pts + obs_pts + safety_pts)

    if total >= 80:
        severity = "critical"
    elif total >= 60:
        severity = "high"
    elif total >= 30:
        severity = "medium"
    else:
        severity = "low"

    if not factors:
        factors.append("No active risk factors detected (0 pts)")

    return total, severity, factors


def calculate_material_stock(
    planned_quantity: float | None,
    opening_stock: float | None,
    received_quantity: float | None,
    issued_quantity: float | None,
) -> dict:
    """
    Deterministic material stock & shortage calculation.
    Returns status 'data_gap' if required quantities are missing.
    """
    if planned_quantity is None or opening_stock is None or received_quantity is None or issued_quantity is None:
        return {
            "available_stock": None,
            "shortage_quantity": None,
            "status": "data_gap",
        }
    available = opening_stock + received_quantity - issued_quantity
    shortage = max(0.0, planned_quantity - available)
    status = "shortage" if shortage > 0 else ("low_stock" if available <= planned_quantity * 0.15 else "adequate")
    return {
        "available_stock": round(available, 3),
        "shortage_quantity": round(shortage, 3),
        "status": status,
    }
