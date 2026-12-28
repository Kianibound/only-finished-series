import { describe, expect, it } from 'vitest';
import {
  joinEpisodeRatings,
  parseImdbEpisodeLine,
  parseImdbRatingLine,
} from './imdb-datasets.service';

describe('parseImdbRatingLine', () => {
  it('parses a title.ratings row', () => {
    expect(parseImdbRatingLine('tt0903747\t9.5\t2134567')).toEqual({
      tconst: 'tt0903747',
      rating: { rating: 9.5, votes: 2134567 },
    });
  });

  it('rejects header and malformed rows', () => {
    expect(parseImdbRatingLine('tconst\taverageRating\tnumVotes')).toBeNull();
    expect(parseImdbRatingLine('tt1\t\\N\t\\N')).toBeNull();
    expect(parseImdbRatingLine('tt1\t8.5\t0')).toBeNull();
    expect(parseImdbRatingLine('tt1\t11\t100')).toBeNull();
    expect(parseImdbRatingLine('tt1')).toBeNull();
  });
});

describe('parseImdbEpisodeLine', () => {
  it('parses a title.episode row', () => {
    expect(parseImdbEpisodeLine('tt0959621\ttt0903747\t1\t1')).toEqual({
      tconst: 'tt0959621',
      episode: {
        parentTconst: 'tt0903747',
        seasonNumber: 1,
        episodeNumber: 1,
      },
    });
  });

  it('skips specials, unknown numbering and header rows', () => {
    expect(
      parseImdbEpisodeLine('tconst\tparentTconst\tseasonNumber\tepisodeNumber'),
    ).toBeNull();
    expect(parseImdbEpisodeLine('tt1\ttt2\t0\t1')).toBeNull();
    expect(parseImdbEpisodeLine('tt1\ttt2\t\\N\t\\N')).toBeNull();
    expect(parseImdbEpisodeLine('tt1\t\\N\t1\t1')).toBeNull();
  });
});

describe('joinEpisodeRatings', () => {
  it('joins episodes to ratings grouped by parent, sorted', () => {
    const episodes = new Map([
      ['ttE2', { parentTconst: 'ttS', seasonNumber: 1, episodeNumber: 2 }],
      ['ttE1', { parentTconst: 'ttS', seasonNumber: 1, episodeNumber: 1 }],
      ['ttE3', { parentTconst: 'ttS', seasonNumber: 2, episodeNumber: 1 }],
      ['ttX1', { parentTconst: 'ttOther', seasonNumber: 1, episodeNumber: 1 }],
    ]);
    const ratings = new Map([
      ['ttE1', { rating: 8.1, votes: 1000 }],
      ['ttE2', { rating: 8.4, votes: 900 }],
      // ttE3 has no rating row: dropped, never fabricated.
      ['ttX1', { rating: 7.0, votes: 10 }],
    ]);

    const result = joinEpisodeRatings(episodes, ratings);

    expect(result.get('ttS')).toEqual([
      { seasonNumber: 1, episodeNumber: 1, rating: 8.1, votes: 1000 },
      { seasonNumber: 1, episodeNumber: 2, rating: 8.4, votes: 900 },
    ]);
    expect(result.get('ttOther')).toHaveLength(1);
  });

  it('keeps the higher-vote row for duplicate season/episode', () => {
    const episodes = new Map([
      ['ttA', { parentTconst: 'ttS', seasonNumber: 1, episodeNumber: 1 }],
      ['ttB', { parentTconst: 'ttS', seasonNumber: 1, episodeNumber: 1 }],
    ]);
    const ratings = new Map([
      ['ttA', { rating: 9.9, votes: 5 }],
      ['ttB', { rating: 8.0, votes: 5000 }],
    ]);

    expect(joinEpisodeRatings(episodes, ratings).get('ttS')).toEqual([
      { seasonNumber: 1, episodeNumber: 1, rating: 8.0, votes: 5000 },
    ]);
  });
});
