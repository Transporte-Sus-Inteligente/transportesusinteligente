# Focused maintenance rules

- Keep the trip-report list on its original intermunicipal date scope and use its own batched grouping module; shared grouping, safety readers and document generators remain unchanged to isolate the optimization.

- Keep the vehicle incident return form in its own dialog and whitelist only existing return columns in the update; this prevents unsupported fields and unrelated incident data from being written.
- Load document libraries inside generation/file-reading functions, and keep date formatting dependency-free; this avoids loading PDF and Excel code for ordinary page reads without changing queries or document layouts.
- Use the dedicated period reader for Dashboard, driver allowances and Base, preserving legacy joins and the `agendamentos` query-key prefix; Base preserves its original intermunicipal scope for the selected date and history capacity checks, loads historical date navigation on demand and retains existing invalidation.