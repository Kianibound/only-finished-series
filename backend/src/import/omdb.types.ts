export interface OmdbResponse {
  Response: 'True' | 'False';
  Title?: string;
  Year?: string;
  totalSeasons?: string;
  Error?: string;
}

export interface OmdbTiebreaker {
  configured: boolean;
  found: boolean;
  title: string | null;
  year: string | null;
  totalSeasons: number | null;
  error: string | null;
}
