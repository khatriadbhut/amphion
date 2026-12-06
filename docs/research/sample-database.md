Use a **tenant-scoped relational database with synthetic workflow histories**. Everything below is a proposed demo design; percentages are assumptions unless explicitly evidenced. [Harmony’s website](https://useharmony.ai/) supports the workflow scope, but does not establish its customer volumes, payer mix, or internal schema.

Types: `id`=UUID, `s`=text, `e`=enum, `t`=UTC timestamp, `d`=date, `n`=decimal, `i`=integer, `b`=boolean, `j`=JSON. Every table has `id`; tenant-owned tables also have `customer_id`.

**† marks all fields in patient-linked rows as PHI-sensitive in production**, including keys, dates, financial information, and metadata. Fully synthetic records contain no actual PHI.

| Entity | Fields and types |
|---|---|
| customers | name:s, vertical:e, lifecycle:e, owner_id:id, monthly_fee:n, renewal_date:d |
| customer_sites | customer_id:id, name/address/timezone:s, supplier_npi:s, billing_system:e |
| staff | name:s, role:e, active:b; roles: implementation, reviewer, CS, sales, compliance, engineering, founder |
| payers / plans | payer name:s; plan payer_id:id, name:s, line_of_business:e, state:s, portal:s, benefit_channel:e |
| referring_providers | name:s, npi:s, specialty:s, practice:s, phone/fax:s |
| patients† | name:s, dob:d, sex:s, address/phone/email:s, language:s, synthetic:b |
| coverages† | patient_id/plan_id:id, member_id/group_id:s, subscriber:j, relationship:e, priority:i, effective/termination:d, pharmacy_BIN/PCN:s? |
| referrals† | patient_id/site_id/provider_id:id, channel:e, received_at:t, urgency:e, intake_state:e, diagnosis_ICD10:s[], order_date:d, need_months:i?, indefinite:b, duplicate_of:id? |
| requested_items† | referral_id:id, HCPCS:s, description:s, quantity:n, unit:s, modifiers:s[], prescription:j |
| documents† | referral_id:id, type:e, received_at:t, pages:i, synthetic_asset_uri:s, signature_state:e, signed_date:d?, OCR_confidence:n |
| extracted_fields† | document_id:id, field_path/raw_value/normalized_value:s, confidence:n, page:i, bounding_box:j, corrected_by:id? |
| requirements† | referral_id:id, required_document_type:e, rule_id:id, status:e, document_id:id? |
| orders† | referral_id:id, external_id:s, system:e, canonical_status:e, vendor_status/WIP/hold_reason:s, created_at/delivered_at:t? |
| order_items† | order_id/requested_item_id:id, HCPCS:s, quantity:n, billing_units:n, rental_or_purchase:e, service_date:d |
| benefit_verifications† | referral_id/coverage_id/site_id:id, checked_at:t, service_date:d, HCPCS:s, eligibility:e, network:e, coverage_period:j, deductible_total/remaining:n?, OOP_remaining:n?, coinsurance:n?, copay:n?, PA_required:e, evidence_document_id:id? |
| prior_authorizations† | coverage_id/referral_id:id, status:e, payer_raw_status:s, auth_number:s?, submitted_at/decision_at:t?, valid_from/to:d?, denial_code/reason:s?, previous_attempt_id:id? |
| authorization_items† | authorization_id/requested_item_id:id, units_requested/approved/used:n, unit:s |
| exceptions† | referral_id/document_id:id?, reason:e, severity:e, status:e, owner_id:id?, opened_at/due_at/resolved_at:t?, resolution:s? |
| agent_runs† | referral_id:id, agent/version:s, stage:e, outcome:e, attempt:i, started_at/ended_at:t, machine_minutes/human_minutes:n, human_touched:b |
| LLM_usage† | run_id:id, provider/model:s, input/cached/output_tokens:i, rate_version:s, cost_USD:n |
| calls_appointments† | referral_id/run_id:id, attempt_at:t, outcome:e, consent_state:e, appointment_at:t?, site_id:id |
| events† | referral_id:id, object_type/id:s, actor_id:id?, actor_type:e, action:s, old/new_state:s?, occurred_at:t |
| go_live_projects / tasks | project customer_id/site_id:id, owner_id:id, target/actual_go_live:d; task project_id:id, type/status:e, due_at/completed_at:t |
| account_issues | customer_id:id, category/severity/status:e, opened_at/resolved_at:t; keep narrative PHI-free |
| payer_rules | plan_id:id, HCPCS/state/site_of_care:s, diagnosis_conditions:j, PA_required:e, effective_from/to:d, source_URL:s, verified_at:t, synthetic_override:b |

Foreign keys enforce customer boundaries. Customers have many sites, patients, projects, and referrals; patients have multiple coverages/referrals. Referrals have documents, requested items, verifications, authorizations, runs, and orders. Authorization-item joins support partial approvals and split orders. Preserve attempts and events rather than overwriting history.

Real fax content supports this structure. Medicare’s **SWO** requires beneficiary name **or** MBI, item description, applicable quantity, practitioner name **or** NPI, order date, and practitioner signature. Diagnosis, demographics, insurance, and length of need are useful additional intake fields—not all universal SWO elements. Face-to-face/WOPD requirements are item-specific. [CMS order requirements](https://www.cms.gov/data-research/monitoring-programs/medicare-fee-service-compliance-programs/medical-review-and-education/dmepos-order-requirements)

Infusion prescriptions additionally need drug/brand, dose and dose unit, weight, route, loading/maintenance frequency, duration/refills, allergies, premedications, line-care instructions, labs, and signed prescriber details. Store these as typed prescription JSON. [Actual IVIG form](https://www.flexcareinfusion.com/content/dam/flex-care/resources/referral-forms/Privigen-Referral-Form.pdf)

Document types: fax cover, SWO, clinical note, face-to-face note, sleep study, oxygen testing, insurance card, infusion prescription, labs, medication list, authorization decision, delivery proof. Retain `legacy_CMN`, but **do not universally block current Medicare orders for missing CMNs/DIFs**: CMS eliminated them for service dates from January 2023. [CMS notice](https://www.cms.gov/files/document/se22002-elimination-certificates-medical-necessity-durable-medical-equipment-information-forms.pdf)

Suggested distributions and values:

- **Intake snapshot, assumed:** received 5%, extracting 5%, review 15%, BV pending 10%, PA pending 10%, ready 5%, order created 45%, cancelled 5%.
- **Order progression:** draft → qualifying/on hold → ready → scheduled → fulfilled → billing ready → closed; cancelled is terminal. Keep vendor labels separately. An older Brightree training guide documents New/Delivered/Closed; NikoHealth explicitly documents **Ready to Fulfil**. These are examples, not complete current enums. [Brightree training](https://anyflip.com/iphz/qzaa/basic), [NikoHealth release](https://news.nikohealth.com/2025/02/02/this-weeks-nikohealth-updates-whats-new/)
- **BV, assumed:** active/inactive/unknown/error = 88/5/4/3%. Network = in/out/unknown. Financial fields remain nullable; unknown is not zero. Procedure-level benefits can include deductibles, copays, coinsurance, and authorization requirements. [Premera](https://providernews.premera.com/new-availity-essentials-tool-now-live/)
- **PA snapshot, assumed:** draft/submitted/pending/more-information/approved/partially-approved/denied/withdrawn = 5/10/15/10/45/5/8/2%. Derive expiry separately. Medicare DME uses affirmed/non-affirmed terminology. Standard review: ≤7 calendar days; expedited: 2 business days. Validity varies—for example, orthoses 60 days versus power mobility 6 months. [CMS timing](https://www.cms.gov/data-research/monitoring-programs/medicare-fee-service-compliance-programs/prior-authorization-and-pre-claim-review-initiatives/prior-authorization-process-certain-durable-medical-equipment-prosthetics-orthotics-and-supplies), [CGS validity](https://www.cgsmedicare.com/jc/pa/index.html)
- **Exceptions, assumed:** illegible field, missing member ID/signature, conflicting demographics, payer unmatched, inactive coverage, missing clinical evidence, PA required, portal unavailable, patient unreachable, duplicate referral. Denials: insufficient medical necessity, incomplete submission, excluded benefit, nonpreferred drug, site restriction.
- **Primary coverage mix, assumed:** DME FFS Medicare/MA/Medicaid/commercial/self-pay = 30/35/15/18/2%; infusion = 20/20/10/48/2%. Include UHC, Aetna, Cigna, Humana, individual BCBS plans, and state Medicaid plans. These are referral shares, not revenue benchmarks.
- **Medicare routing:** beneficiary residence determines DME MAC jurisdiction: A/D Noridian; B/C CGS. MAC is an administrator, not a separate insurance product. [Jurisdiction guide](https://www.cgsmedicare.com/pdf/dme/cgs_and_noridian_tools_and_resources.pdf)
- **Catalogue:** E0601 CPAP, K0001 standard wheelchair, E1390 oxygen concentrator; infusion J1569 Gammagard, 500 mg/unit; J1745 infliximab, 10 mg/unit; J1756 iron sucrose, 1 mg/unit. Keep clinical dose separate from billing units. [CMS DME descriptors](https://www.cms.gov/regulations-and-guidance/regulations-and-policies/quarterlyproviderupdates/downloads/cms1471cn.pdf), [drug descriptors](https://www.cms.gov/files/document/jw-modifier-jz-modifier-policy-hcpcs-codes.pdf)
- **Scale/timing:** simulate 12 fictional customers, 28 sites, approximately 25,000 referrals over 180 days. Assume 15–45 manual intake minutes, 2–8 automated minutes, and 1–10 days waiting for documents. A Brightree customer case reports 110–130 orders/day and review falling from 15–45 to approximately 3 minutes; this is one vendor-reported example. [Case study](https://www.brightree.com/wp-content/uploads/2026/09/BT_CS_ADVENT_HEALTH_FNL.pdf)

Expose these tenant-filtered, read-only queries:

| Query | Returns |
|---|---|
| flagged_referrals_today | Open flags received today |
| missing_documents_aging | Missing requirements, age, owner |
| pa_board | Latest attempt and decision |
| pa_expiring_soon | Approvals ending within 30 days |
| pa_units_remaining | Approved minus used units |
| payer_needs_pa | Dated plan/code/location rule |
| inactive_coverage_queue | Latest inactive BV results |
| referral_turnaround | Median/p90 elapsed processing time |
| autonomy_rate_by_customer_week | Created orders with zero human actions ÷ all created orders |
| automation_failure_rate | Failed runs and uncompleted referrals |
| llm_cost_per_referral | All attempts’ costs per referral |
| exception_reason_trends | Weekly reason counts/resolution times |
| scheduling_followups | Unreached patients and next attempts |
| customer_health | Volume, backlog, autonomy, issues, renewal |
| qbr_one_pager | Quarterly trends, costs, outcomes, rollout progress |

Generate with [Faker](https://fakerjs.dev/api/faker.html), seed `20261206`, pinned package versions, fixed clock `2026-12-06T12:00:00Z`, and deterministic IDs. Generate histories first; derive snapshots and metrics. Correlate complexity with exceptions, retries, human minutes, and cost. Validate chronology, tenant keys, authorization windows, and units. Use explicitly modeled LLM prices.

Optionally source coherent clinical histories from [Synthea](https://github.com/synthetichealth/synthea), then add operational events. Map referrals to [ServiceRequest](https://hl7.org/fhir/R4/servicerequest.html), insurance to [Coverage](https://hl7.org/fhir/R4/coverage.html), BV to [CoverageEligibilityResponse](https://hl7.org/fhir/R4/coverageeligibilityresponse.html), and PA adjudication to [ClaimResponse](https://hl7.org/fhir/R4/claimresponse.html).

Use names such as **“DEMO Avery Sample-0042,”** `example.invalid` emails, fictional addresses, `SYN-` member/auth identifiers, mock providers, and visibly watermarked documents. Set `synthetic=true` everywhere and connect only to mocks. Never copy real patients, signatures, or portal screenshots.