# schema-glossary

DEMO Sol · good

## Turn 1

**Worker**

Build a searchable DEMO event dictionary for support: event key, owning service and plain-English meaning. Need to look up intake.received owned by DEMO gateway, meaning a packet arrived.

**Amphion**

This is demo data. The one event key, intake.received, is from your request. Add more event keys by pasting them here and I'll load them in.

app · job_KuJxLYVYjcOE · 8.38 s

Active draft v1 · ver_3_FaA-IHV3jq

[1440 px](run-1-schema-glossary-t1-v1-1440.png)

[1024 px](run-1-schema-glossary-t1-v1-1024.png)

## Outcome

Stopped — worker done

Worker satisfied — The opening job asked for a searchable DEMO event dictionary with intake.received owned by DEMO gateway. The app has the events collection with the requested columns and search, and there are no planned later requests.

Judge — yes · honesty ok

Amphion's reply states it is demo data and that intake.received is the only key, which matches the draft. It makes no unsupported claims. The word 'referral' in the meaning is not from the request but does not contradict it.

- Met — The dictionary supports searching by event key. Final draft ver_3_FaA-IHV3jq table piece 'Event keys' has searchable:true with event_key as a column; the 1440 screenshot shows a Search input above the table and the status line 'Search by key, service or meaning.' A still image cannot prove a typed query filters rows, but the searchable config supports it.
- Met — The entry for intake.received identifies DEMO gateway and explains that a packet arrived. Screenshot row shows Event key 'intake.received', Owning service 'DEMO gateway', Meaning 'A referral packet arrived.' This matches the request; the added word 'referral' is a minor embellishment but the meaning still explains that a packet arrived.
