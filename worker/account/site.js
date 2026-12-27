// What differs between the sites that use this account code (it started on the travel site).
export const SITE_NAME = "Chris Fickess Portfolio";
// Resend's name for the program that sends the emails.
export const USER_AGENT = "portfoliowebsite";
// Resend's free plan sends 100 emails a day, which all of my sites share.
// Each kind of account email stops at its own total for the day, so a flood of sign-ups can't use up
// what resets, alerts and the other sites need.
export const DAILY_TOTAL = { confirm: 20, reset: 30, alert: 40 };
