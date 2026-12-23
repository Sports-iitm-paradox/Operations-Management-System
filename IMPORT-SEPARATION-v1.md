# Import separation

- The Import Data page now has independent Duty Roster and Issue Log import panels, each with its own template, file selection, preview, validation report and confirmation.
- Roster imports require `Member Directory` and `Online Duty Roster`; they do not require or process an Issue Log sheet.
- Issue imports require only `Issue Log`; they resolve event names against existing Sports OMS events and do not create members, sessions or duties.
- The legacy `combined` import mode remains available for backward compatibility.
- Preview and commit jobs are scoped by import type and filename so a preview for one import cannot authorize a different import flow.
