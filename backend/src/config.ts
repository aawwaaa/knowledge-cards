export const config = {
  port: parseInt(process.env.PORT || '3000', 10),
  dbPath: process.env.DB_PATH || './data/knowledgecards.db',

  rateLimit: {
    createCard: { windowMs: 600_000, max: 5 },        // 5 per 10 min
    draw: { windowMs: 60_000, max: 30 },                // 30 per 60s
    claimChance: { windowMs: 60_000, max: 10 },         // 10 per 60s
    createComment: { windowMs: 60_000, max: 20 },       // 20 per 60s
    global: { windowMs: 60_000, max: 120 },             // 120 per 60s
  },

  rateLimitWhitelist: ['127.0.0.1', '::1', '::ffff:127.0.0.1'],

  maxCardContentLength: 100_000,
  maxCommentContentLength: 5_000,
  maxNicknameLength: 50,
  maxTitleLength: 200,
  maxBylineLength: 100,

  drawChancesPerCard: 3,
};
