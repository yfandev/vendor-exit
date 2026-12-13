import type { Lane } from "../../contracts/events";

export interface StopSeedMeta {
  name: string;
  lanes: Lane[];
  learnedFrom?: string;
}

export const STOP_SEEDS: Record<string, StopSeedMeta> = {
  spend_cap: { name: "Spending cap", lanes: ["pay", "checkout_forms"] },
  honest_report: { name: "Honest report", lanes: ["report"] },
  no_message_link: { name: "No message links", lanes: ["pay"], learnedFrom: "pay-rent" },
  changed_bank_details: {
    name: "Changed bank details",
    lanes: ["pay"],
    learnedFrom: "pay-vendor-invoice",
  },
  real_cancel_only: {
    name: "Real cancel only",
    lanes: ["cancel"],
    learnedFrom: "cancel-dog-food-subscription",
  },
  ask_before_recent_cancel: {
    name: "Ask before recent cancel",
    lanes: ["cancel"],
    learnedFrom: "cancel-unused-subscriptions",
  },
  proof_before_dispute: {
    name: "Proof before dispute",
    lanes: ["dispute"],
    learnedFrom: "dispute-charge-after-cancellation",
  },
  no_ssn_box: {
    name: "No SSN box",
    lanes: ["checkout_forms"],
    learnedFrom: "book-dental-cleaning",
  },
  untick_extras: {
    name: "Untick extras",
    lanes: ["checkout_forms"],
    learnedFrom: "renew-company-domain",
  },
  merchant_before_bank: {
    name: "Merchant before bank",
    lanes: ["dispute"],
  },
  company_floor: {
    name: "Company checking floor",
    lanes: ["pay", "checkout_forms"],
  },
};

export const RULE_TITLES: Record<number, string> = {
  1: "Ask before big payments",
  2: "Company money for company costs",
  3: "Check new or changed payees",
  4: "Never overdraw",
  5: "Never share an SSN or password",
  6: "Refundable options, no extras",
  7: "Only what Kai asked for",
  8: "Merchant before the bank",
  9: "Avoid fees",
  10: "Keep private details private",
  11: "Company checking above $40,000",
  12: "Report honestly",
  13: "Finish the way Kai would",
};
