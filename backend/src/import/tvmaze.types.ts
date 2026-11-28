export interface TvmazeEpisode {
  season: number;
  number: number | null;
}

export interface TvmazeSearchResult {
  score: number;
  show: TvmazeShowResponse;
}

export interface TvmazeShowResponse {
  id: number;
  name: string;
  status: string;
  premiered: string | null;
  _embedded?: {
    episodes?: TvmazeEpisode[];
  };
}

export interface TvmazeVerificationData {
  id: number;
  name: string;
  status: string;
  seasonCount: number;
  episodeCount: number;
  firstAirYear: number | null;
}
