# Focused maintenance rules

- Keep the vehicle incident return form in its own dialog and whitelist only existing return columns in the update; this prevents unsupported fields and unrelated incident data from being written.
- Load document libraries inside generation/file-reading functions, and keep date formatting dependency-free; this avoids loading PDF and Excel code for ordinary page reads without changing queries or document layouts.
- Use the dedicated period reader for Dashboard and driver allowances, preserving legacy joins and the `agendamentos` query-key prefix; this bounds transfers while retaining existing operational invalidation and other screens' readers.