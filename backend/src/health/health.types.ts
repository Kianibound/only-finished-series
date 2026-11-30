export interface HealthResponse {
  status: 'ok';
}

export interface HealthDbResponse {
  status: 'ok' | 'error';
}
