# Review notes for the harness loop

The brief and the amended patient-warning decision agree. The warning deliberately omits “free”.
Prompts, contracts, prompt material and `server/ai/*` were left unchanged.

## Decisions reconciled

- Build named views the kit lacks as custom pieces, and disclose any differences from the request in the note.
- The historical item-5 envelope includes model-generated sample rows and brief notes. The current
  contracts and the owner's newer amendment supersede it: use the strict current schemas, guard the
  build's sample rows, and own capabilities/brief on the server. Added edit collections use the generator.
- The earlier first-brief template mentions source, audience and outcome. This brief explicitly asks
  for purpose plus the understood line, so assembly follows that smaller template. The understood
  line is capped at the brief schema's 200 characters (the plan permits 240).
- Decision D says logic is medium while the brief puts logic inside the low-thinking BuildSchema
  answer. The integration amendment uses low for planning (measured medium takes 15–27 s), build and
  edit; custom writers still use medium. Named settings live together in settings.ts.
- Item 10 permits cross-imports between custom pieces, but the existing generator and custom-piece
  prompt explicitly require no imports. The harness follows that current convention.
- The memory decision says the person's request is last, while the required existing Gemini adapter
  places labelled person text before untrusted app context (the locked hygiene order). The harness
  calls the existing prompts/adapter unchanged; prompt owners should reconcile this ordering.

## Implementation choices where the brief leaves details open

- Pending frames use a separate job_frames table and the existing sealed host, never a provisional
  app/version. Their bridge reads generated samples and permission-checked sample company queries;
  every write is refused. The parent forwards frame reports using the current revisionId. Requiring
  that extra field on /preview rejects late reports from earlier repaired revisions.
- The ten-second preview timeout counts within the overall active deadline. Human questions and
  patient confirmation pause that deadline; reloads preserve jobs; server restart fails interrupted
  work instead of trying to recreate an in-flight provider call.
- The keeper has a 1.5-second sub-deadline so a hung keeper leaves time for Flash. It is never retried.
  Credit exhaustion and the spend cap terminate the whole job immediately, including in the keeper;
  other keeper failures use the safe fallback. Marked skipped exchanges are included on the next call.
- A keeper question is dismissed with {dismiss:true}, or answered with {answers:{message:"..."}}.
  An answer completes the question job and starts a fresh message/job; no old Flash call resumes.
- A pure preference saves directly only when its previous version was already health=ok. An unchecked
  predecessor still needs the sealed preview. Rejections/preferences on failed edits live in app_memory,
  anchored to the draft version, so restoring another version also restores its authoritative brief.
- Successful edit requests supply askedFor because EditSchema has no asks field. Known person names
  and detected patient identifiers are conservatively excluded; the original message stays in the
  thread. This local filter is not a general de-identification system. The keeper compacts intent;
  askedFor retains at most twenty recent asks, while saidNoTo is never silently truncated.
- Inter-token whitespace tolerance leaves strings, templates, comments and regex literals intact.
  Multiple disjoint code changes use original-body offsets and apply in reverse; overlaps fail.
- A removed field is hidden in the schema, leaving saved rows intact; a changed type or a same-label
  replacement under a new id requires a migration. Declared dependents block referenced removals.
- Engine-relative placements are pinned to preserve geometry. layout.aiPlaced records their provenance,
  so future AI edits can move them while actual hand placements stay authoritative.
- Model RPM limits cannot be discovered offline. Conservative local ceilings default to Flash=10 and
  Lite=20, configurable by GEMINI_FLASH_RPM/GEMINI_LITE_RPM below the actual project quotas.
- The old compiler signalled ready before data loaded and omitted examples from the generated spec.
  Generation now carries example metadata; the sealed runtime waits for data and runs examples plus
  sample/zero/large/empty checks. It mounts inactive kit form groups without submissions. A piece
  boundary reports its id and preserves its footprint; an error suppresses subsequent ready reports.
- Existing socket-based foundation tests were converted to in-process HTTP dispatch without dropping
  assertions. Route, auth, host, CSP, session and SSE tests now run without network access.

## Prompt/contract follow-ups (not changed here)

- add_logic has no examples field and edits have no planning stage: new formulas added during an edit
  cannot carry plan-authored fixed assertions. Existing assertions remain unchanged; new logic still
  gets return-type and boundary checks inside the frame.
- Plans allow zero examples; a declined plan may have an empty outline under the newer authored contract.
  A non-declined plan still requires at least one piece.
- Arbitrary custom UI has no manifest of conditional states or asynchronous work. Kit form groups are
  checked, but exhaustive traversal of custom hidden states cannot be guaranteed. A declared test-state
  manifest and a report of unchecked states would make that requirement implementable.
- The existing bridge report contract has no separate pieceId field; piece boundaries encode it in
  the error detail, which the preview endpoint extracts (an explicit pieceId is also accepted).
- The current provider/model/pricing types expose no Claude implementation. The brief's Gemini-only
  provider path is implemented; the optional Claude fallback mentioned in older decisions remains a
  provider-layer follow-up, outside the instruction to leave server/ai unchanged.
