export interface TmdbDiscoverItem {
  id: number;
  name: string;
  original_name: string;
  overview: string;
  first_air_date: string;
  last_air_date: string | null;
  vote_average: number;
  vote_count: number;
  /** TMDB popularity score; discover sorts by it. Optional: not every
   * discover-shaped fixture carries it. */
  popularity?: number;
  poster_path: string | null;
  backdrop_path: string | null;
  type?: number | string;
}

export interface TmdbDiscoverResponse {
  page: number;
  results: TmdbDiscoverItem[];
  total_pages: number;
}

export interface TmdbSearchItem {
  id: number;
  name?: string;
  original_name?: string;
  first_air_date?: string | null;
}

export interface TmdbSearchResponse {
  page: number;
  results: TmdbSearchItem[];
  total_pages: number;
}

export interface TmdbGenre {
  id: number;
  name: string;
}

export interface TmdbNetwork {
  id: number;
  name: string;
  logo_path: string | null;
}

export interface TmdbCreator {
  id: number;
  name: string;
  profile_path: string | null;
}

export interface TmdbCastMember {
  id: number;
  name: string;
  character: string | null;
  order: number | null;
  profile_path: string | null;
}

export interface TmdbCrewMember {
  id: number;
  name: string;
  job: string;
  profile_path: string | null;
}

export interface TmdbCreditsResponse {
  id: number;
  cast: TmdbCastMember[];
  crew: TmdbCrewMember[];
}

export interface TmdbSeason {
  season_number: number;
  episode_count: number | null;
  air_date: string | null;
  poster_path: string | null;
}

export interface TmdbVideo {
  id: string;
  name: string;
  key: string;
  site: string;
  type: string;
  official: boolean;
  published_at: string;
}

export interface TmdbVideosResponse {
  id: number;
  results: TmdbVideo[];
}

export interface TmdbExternalIds {
  imdb_id?: string | null;
  tvdb_id?: number | null;
  tvrage_id?: number | null;
  wikidata_id?: string | null;
}

export interface TmdbTvDetails {
  id: number;
  name: string;
  original_name: string;
  original_language?: string;
  origin_country?: string[];
  external_ids?: TmdbExternalIds;
  overview: string;
  status: string;
  type?: number | string;
  first_air_date: string;
  last_air_date: string | null;
  number_of_seasons: number;
  number_of_episodes: number;
  episode_run_time?: number[];
  vote_average: number;
  vote_count: number;
  poster_path: string | null;
  backdrop_path: string | null;
  genres: TmdbGenre[];
  networks: TmdbNetwork[];
  seasons: TmdbSeason[];
  created_by?: TmdbCreator[];
}

export interface TmdbSeriesDetailsWithCredits extends TmdbTvDetails {
  credits: TmdbCreditsResponse;
  videos: TmdbVideosResponse;
}
