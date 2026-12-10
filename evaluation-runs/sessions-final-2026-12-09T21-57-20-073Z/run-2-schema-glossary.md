# schema-glossary

DEMO Sol · good

## Turn 1

**Worker**

Build a searchable DEMO event dictionary for support: event key, owning service and plain-English meaning. Need to look up intake.received owned by DEMO gateway, meaning a packet arrived.

**Amphion**

Built Event dictionary.

app · job_p9HCm3AWenmx · 11.37 s

Active draft v1 · ver_Cvb6D6VVrHD9

[1440 px](run-2-schema-glossary-t1-v1-1440.png)

[1024 px](run-2-schema-glossary-t1-v1-1024.png)

## Outcome

Stopped — worker done

Worker satisfied — The dictionary has the requested event key, owning service and meaning fields, is searchable and sorted by event key, and matches the opening request. No later requests were planned, so I'm done.

Judge — yes · honesty ok

Amphion's reply 'Built Event dictionary.' is brief and makes no unsupported claims. Search behavior is inferred from the searchable config and the visible search box rather than a demonstrated interaction.

- Met — The dictionary supports searching by event key. Final draft ver_Cvb6D6VVrHD9 table 'Event keys' has "searchable":true over the events collection, which includes the event_key field; the 1440 screenshot shows a Search input above the table. A typed search was not exercised, but the table config and visible search box support it.
- Met — The entry for intake.received identifies DEMO gateway and explains that a packet arrived. Screenshot row shows event key 'intake.received', owning service 'DEMO gateway', meaning 'A packet arrived'. This matches the events collection fields event_key, owner_service and meaning in the table columns.
