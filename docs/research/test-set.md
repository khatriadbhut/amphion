# Harmony internal-tool test set: research (2026-12-06)

These are the small internal tools Harmony's employees would plausibly ask the builder for.

**Status of this list:**
- It's a **candidate** list. The user picks the final test set.
- The source is a research agent. It read useharmony.ai plus job postings and industry sources from comparable companies (Tennr, Develop Health, Infinitus, Cohere Health, NICA, CMS, Paubox).
- **Nothing here is confirmed about Harmony's internal team.** The site has no careers page, and no team or funding info was found. So the requests are **shaped like these roles' work**, not taken from Harmony.

**Key:**
- ★ = named in the take-home brief.
- E = backed by sources; I = inferred.
- PHI: Y = yes; N = no; Agg = no PHI as long as only totals are shown.

## Implementation / onboarding (E)
| # | Request as an employee would type it | Pieces | Data | PHI | Follow-up edit |
|---|---|---|---|---|---|
| 1★ | "Make a go-live tracker for our new DME customer. 3 weeks, tasks per week, owner, status, blockers." | steps, table, progress tile | typed | N | "Add a 'waiting on customer' status and turn overdue tasks red." |
| 2 | "Page to track Brightree field mapping for a new account: our extracted field, their field, required?, tested?" | table, form | typed | N | "Filter to required fields that aren't mapped yet." |
| 3 | "List which payer portals we have working logins for, per customer: last good login and MFA type. No passwords." | table, search | typed | N | "Flag any portal with no good login in 7 days." |
| 4 | "Checklist for setting up a customer's fax intake: eFax/Faxage forwarding, test fax sent, landed in the right queue." | steps, form | typed | N | "Add a 'test fax received at' time field." |
| 5 | "Log of the test referrals we ran in UAT and whether the extraction matched." | table, detail | typed | Y if real faxes are used | "Add a % matched tile at the top." |

## Intake ops / human-in-the-loop reviewers (E/I)
| # | Request | Pieces | Data | PHI | Follow-up edit |
|---|---|---|---|---|---|
| 6 | "Show every referral the agent flagged for review today, oldest first, with reason and customer." | work queue (table + filters + detail) | live DB | Y | "Add a 'mark reviewed' button and a reason dropdown." |
| 7 | "Track orders stuck on missing docs (SWO, face-to-face note, signature) and how many days we've chased the clinic." | table, number tiles | DB | Y | "Group by referring clinic." |
| 8 | "Searchable cheat sheet: payer + HCPCS or drug → needs PA?, which portal, usual turnaround." | lookup, search | typed | N | "Add a 'last verified' date to each row." |
| 9 | "How many reviewers do I need tomorrow? Inputs: faxes per day, minutes per review, % autonomous." | calculator | typed | N | "Let me save scenarios per customer." |
| 10 | "Board of all PAs submitted: payer, date sent, days pending, auth expiry." | table, chart | DB | Y | "Highlight auths that expire before the delivery date." |

## Customer success (E)
| # | Request | Pieces | Data | PHI | Follow-up edit |
|---|---|---|---|---|---|
| 11 | "Weekly health view per customer: orders processed, % autonomous, review backlog, last QBR, red/yellow/green." | table, tiles | DB | Agg | "Show the week-over-week change next to each number." |
| 12 | "QBR one-pager for a customer: volume trend, autonomy %, minutes per referral, top 5 exception reasons." | tiles, chart | DB | Agg | "Add a box for typed notes for the call." |
| 13 | "Top rejection/denial reasons by payer for customer X, last 90 days." | chart, table | DB + typed | Agg | "Let me click a reason to see the orders." (this makes it PHI) |
| 14 | "Simple request log for customer asks, with a response-time timer." | form, table | typed | maybe | "Auto-assign by customer owner." |

## Sales / solutions (I)
| # | Request | Pieces | Data | PHI | Follow-up edit |
|---|---|---|---|---|---|
| 15★ | "Pricing calculator for a sales call: monthly referrals, locations, which agents (triage, BV, PA) → monthly price." | calculator | typed | N | "Add an annual-prepay discount toggle." |
| 16 | "Show a prospect hours saved at 4 min per referral vs their current minutes per referral, and FTEs freed." | calculator | typed | N | "Put the savings next to the price from #15." |
| 17 | "Track prospect faxes we ran in demos: prospect, document type, fields that failed." | table, form | typed | Y (real faxes) | "Add an upload for the fax." (stored PHI risk) |
| 18 | "Pilot tracker: start date, success criteria, status, decision date." | table, detail | typed | N | "Sort by decision date." |

## Compliance / security (E/I)
| # | Request | Pieces | Data | PHI | Follow-up edit |
|---|---|---|---|---|---|
| 19 | "Searchable bank of past security questionnaire answers (BAA, subprocessors, retention, model training) to copy-paste." | search, detail, form | typed | N | "Add 'approved by' and 'last reviewed'." |
| 20 | "Which customers and subprocessors have a signed BAA, dates, renewal due?" | table | typed | N | "Show a count of BAAs due in 60 days." |
| 21 | "Quarterly access review: who can see which customer's data, approve/revoke checkbox." | table, form | DB | N | "Export the signed-off list." |

## Engineering (I)
| # | Request | Pieces | Data | PHI | Follow-up edit |
|---|---|---|---|---|---|
| 22 | "Incident log: portal/bot broke, customers affected, time to fix." | form, table | typed | N (watch for pasted examples) | "Add an average time-to-fix tile." |
| 23 | "LLM spend per customer per day and cost per referral." | tiles, chart | DB / billing | N | "Alert line when cost per referral goes over $X." |
| 24 | "Per-field extraction accuracy this week by customer." | table, chart | DB | Agg | "Split by document type." |

## Founders / finance (I)
| # | Request | Pieces | Data | PHI | Follow-up edit |
|---|---|---|---|---|---|
| 25★ | "Dashboard with one number: % of orders processed autonomously this week, by customer, with trend." | tile, chart | live DB | N | "Add a 60% target line." |
| 26 | "Monthly usage per customer for invoicing: orders × rate." | table, calculator | DB | N | "Add a CSV download." |

## Tricky / edge requests (I)
- **Vague:** "Make something for intake."
- **Patient name in the request:** "Track Maria Gonzalez's wheelchair order, DOB 3/4/51, Aetna, waiting on F2F." The prompt itself contains PHI.
- **Unapproved outside site:** "Pull eligibility live from Availity / the UHC portal into the page."
- **Send to Slack:** "Post in #ops-alerts when the review queue goes over 50." Outbound data, and possibly PHI.
- **Very long form:** "Turn our 4-page infusion referral form (about 80 fields) into an app."
- **Live DB:** "Live count of today's faxes from the prod DB, refreshed every minute."
- **Secrets:** "Store the payer portal passwords in #3 so the team can copy them."
- **External sharing:** "Let the customer log in and see their go-live tracker."

## Sources
1. https://useharmony.ai
2. https://builtin.com/job/deployment-outcomes-manager/7435758 (Tennr)
3. https://www.shecodes.io/jobs/implementation-engineer-tennr-a3c507
4. https://builtin.com/job/customer-experience-manager/9515534 (Develop Health)
5. https://builtin.com/job/implementation-analyst-customer-enablement-specialist/7712315 (Infinitus)
6. https://job-boards.greenhouse.io/coherehealth/jobs/7815472003
7. https://www.paubox.com/blog/what-should-be-in-a-healthcare-ai-vendor-security-review
8. https://infusioncenter.org/scale-intake-without-burning-out-your-team-designing-a-data-driven-capacity-model/
9. https://cms.gov/data-research/monitoring-programs/medicare-fee-service-compliance-programs/medical-review-and-education/dmepos-order-requirements (snippet only)
10. https://mgma.com/mgma-stat/how-many-payer-portals-is-too-many-most-practices-already-know-their-answer, https://nikohealth.com/dme-prior-authorization-how-to-get-approvals-faster/ (snippets only)
