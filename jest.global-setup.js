/**
 * The tests run on the site's clock, as the phones do. In CI the clock is UTC: between 22:00 or 23:00
 * and midnight there, the phone's day and the business's day (Paris) are two different days, and on
 * the last evening of a month the fixtures' month is not the month the screens open on.
 */
module.exports = () => {
  process.env.TZ = "Europe/Paris";
};
