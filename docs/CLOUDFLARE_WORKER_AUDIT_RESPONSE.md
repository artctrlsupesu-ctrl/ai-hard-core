# Cloudflare Worker script audit response

The account-scoped Workers Scripts GET endpoint returns the Worker script as raw multipart content, not a JSON envelope. Therefore the connection audit validates the HTTP status (200, or 204 for an asset-only Worker) and does not attempt to parse the response with `jq`.
