# PAC Flow

Production-style PAC testing and debugging app built with Next.js. It executes `FindProxyForURL(url, host)` in a deterministic Node.js `vm` sandbox, traces branch decisions, supports bulk tests, simulates DNS and client IP environments, and exposes API endpoints for programmatic use.

## Features

- Sandboxed PAC execution with timeout and disabled dynamic code generation
- Built-in PAC helpers: `dnsDomainIs`, `shExpMatch`, `isInNet`, `dnsResolve`, `myIpAddress`, `alert`
- Rule trace with matched conditions and return line tracking
- Single and bulk evaluation UI with Monaco editor
- Explain mode and optimization suggestions
- Shareable state links
- Dockerized deployment path

## Run locally

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

## API

### `POST /api/evaluate`

```json
{
  "pacScript": "function FindProxyForURL(url, host) { return 'DIRECT'; }",
  "url": "https://example.com",
  "host": "example.com",
  "clientIp": "10.0.0.2",
  "dnsMap": {
    "db.internal.example.com": "10.0.0.10"
  }
}
```

### `POST /api/bulk-evaluate`

```json
{
  "pacScript": "function FindProxyForURL(url, host) { return 'DIRECT'; }",
  "tests": [
    { "url": "https://example.com", "host": "example.com", "clientIp": "10.0.0.2" }
  ]
}
```

## Docker

```bash
docker build -t pac-debugger .
docker run -p 3000:3000 pac-debugger
```

## Notes

- `dnsResolve` is deterministic and only uses the provided `dnsMap`.
- `myIpAddress` is mocked from user input.
- Share records are in-memory for this first production slice; swap the `shareStore` in `src/app/api/share/route.ts` for PostgreSQL or MongoDB persistence in the next iteration.
