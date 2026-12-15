export interface ProjectDetail {
  id: string;
  name: string;
  code: string;
  location_text: string | null;
  description: string | null;
  start_date: string | null;
  target_end_date: string | null;
  status: string;
  zones_count: number;
  milestones_count: number;
  open_risks_count: number;
}

export interface ZoneItem {
  id: string;
  code: string;
  name: string;
  description: string | null;
}

export interface MilestoneItem {
  id: string;
  zone_id: string | null;
  zone_name: string | null;
  task_code: string;
  name: string;
  planned_start: string | null;
  planned_finish: string | null;
  actual_finish: string | null;
  status: string;
  weight: number;
  predecessor_codes: string[];
  finish_variance_days: number | null;
  variance_is_estimate: boolean;
}

export interface EvidenceItem {
  id: string;
  zone_id: string | null;
  zone_name: string | null;
  evidence_type: string;
  filename: string;
  mime_type: string;
  capture_time: string | null;
  created_at: string;
  has_thumbnail: boolean;
  metadata_json: Record<string, unknown>;
  extractions: Array<{
    id: string;
    extraction_type: string;
    model_id: string | null;
    status: string;
    parsed_output: Record<string, unknown>;
  }>;
}

export interface FindingItem {
  id: string;
  zone_id: string | null;
  zone_name: string | null;
  finding_type: string;
  severity: string;
  title: string;
  description: string;
  confidence: number | null;
  score: number | null;
  status: string;
  source_refs_json: Array<{
    evidence_id?: string;
    source_filename?: string;
    source_type?: string;
    excerpt?: string;
  }>;
  factors_json: string[];
  proposed_action: string | null;
  is_synthetic_demo: boolean;
  created_at: string;
}

export interface ObservationItem {
  id: string;
  zone_id: string | null;
  zone_name: string | null;
  evidence_id: string | null;
  observation_type: string;
  description: string;
  confidence: number | null;
  review_status: string;
  created_by_agent: string | null;
  is_synthetic_demo: boolean;
  observed_at: string;
}

export interface MaterialSummaryItem {
  id: string;
  item_code: string;
  name: string;
  unit: string;
  planned_quantity: number;
  opening_stock: number;
  received_quantity: number;
  issued_quantity: number;
  available_stock: number;
  shortage_quantity: number;
  status: string;
}

export interface DocumentItem {
  id: string;
  filename: string;
  document_type: string;
  revision: string;
  approval_status: string;
  zone_id: string | null;
  created_at: string;
  chunks_count: number;
}

export interface AgentRunItem {
  id: string;
  workflow_type: string;
  status: string;
  started_at: string | null;
  finished_at: string | null;
  error_summary: string | null;
  usage_json: Record<string, unknown>;
  created_at: string;
}

export interface AgentStepItem {
  id: string;
  node_name: string;
  status: string;
  input_summary: string | null;
  output_summary: string | null;
  model_id: string | null;
  duration_ms: number | null;
  error_json: Record<string, unknown> | null;
}

export interface ReportItem {
  id: string;
  title: string;
  period_start: string;
  period_end: string;
  status: string;
  summary_json: Record<string, unknown>;
  created_at: string;
}

export interface DashboardSummary {
  total_zones: number;
  total_milestones: number;
  completed_confirmed_milestones: number;
  delayed_milestones: number;
  at_risk_milestones: number;
  total_evidence: number;
  pending_review_findings: number;
  confirmed_findings: number;
  high_or_critical_risks: number;
  material_shortages_count: number;
  latest_agent_run_status: string | null;
}

export interface UsageSummary {
  date: string;
  total_requests: number;
  daily_budget?: number;
  total_tokens: number;
  by_model: Array<{
    model_id: string;
    project_id: string | null;
    requests: number;
    tokens: number;
  }>;
}
