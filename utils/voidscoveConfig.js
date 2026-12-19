// Everything for the VoidsCove bank, pay and steal system. Change numbers here.

const DAY = 24 * 60 * 60 * 1000;

module.exports = {
  PIN_LENGTH: 4,
  MAX_PIN_TRIES: 3, // wrong PINs in a row before a lock
  LOCK_MS: 10 * 60 * 1000,
  PAY_CONFIRM_MS: 5 * 60 * 1000, // how long a payment waits for Yes / No

  // Shop prices (VB, paid from cash).
  PRICES: {
    bank_prot: 25, // per month
    cash_prot: 25, // per month
    hack_kit: 40, // one kit = one bank hack attempt
    cd_step: 50, // each upgrade takes 1 day off the steal cooldown
  },

  PROTECTION_MS: 30 * DAY,
  RENEW_GRACE_MS: 12 * 60 * 60 * 1000, // time to answer the "keep it another month?" DM

  STEAL: {
    chance: 0.1, // 10% to win, so 90% of tries fail
    cooldownDays: 2, // base cooldown. Each cooldown upgrade takes 1 day off
    immuneMs: 2 * DAY, // after a successful steal, nobody else can target that person
    cashMin: 0.01, // a win takes between 1% and 5% of cash
    cashMax: 0.05,
    bankMin: 0.01, // a bank hack takes between 1% and 5% of the bank
    bankMax: 0.05,
    minTarget: 5, // not worth it below this much
  },

  // Forgot PIN: the panel with the Reset here button, and where staff review requests.
  PIN_CHANNEL_ID: '1577204374990757908',
  PIN_REVIEW_CHANNEL_ID: '1581931489036079185',
  PIN_REQUEST_COOLDOWN_MS: 24 * 60 * 60 * 1000, // one request per day per person

  LOG_CHANNEL_ID: '1582026775511441458',

  // v!cove job and v!cove gamble only work in this channel. The jobs help message is stuck here too.
  JOBS_CHANNEL_ID: '1582027778667188356',

  WORK: {
    cooldownMs: 24 * 60 * 60 * 1000, // one shift per person per day
    maxPay: 50,
  },

  GAMBLE: {
    winChance: 0.3,
    min: 5,
    max: 1000,
  },

  // /voidscove center -> Cut VB
  CUT_PERCENT: 60,
};
