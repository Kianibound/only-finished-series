export interface MyVerdictResponse {
  score: number | null;
}

export interface SaveVerdictResponse {
  score: number;
}

export interface VerdictStatsResponse {
  average: number | null;
  count: number;
}
