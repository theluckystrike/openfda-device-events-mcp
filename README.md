# openfda-device-events-mcp

Live OpenFDA MAUDE medical device adverse event lookup over Model Context Protocol (MCP). Medtech quality teams, regulatory affairs analysts, post-market surveillance engineers, and healthcare AI agents can search FDA device adverse events, check malfunction trends, pull manufacturer statistics, and read MedWatch MDR narratives with zero API keys and zero sign-up. It connects right away.

## Hosted endpoint

Point any Streamable HTTP MCP client at the free hosted Cloudflare Worker endpoint.

```text
https://openfda-device-events-mcp.lipmichal.workers.dev/mcp
```

## Available tools

| Tool | Purpose |
| --- | --- |
| `search_device_events` | Search FDA MAUDE medical device adverse event reports by brand name, generic name, manufacturer, or event type |
| `get_device_event_by_report_number` | Fetch full FDA MAUDE event details, device class, patient outcomes, and MDR narratives by report number |
| `get_manufacturer_device_stats` | Aggregate top FDA MAUDE counts by manufacturer, generic device name, event type, or FDA product code |
| `search_device_malfunctions` | Filter FDA MAUDE reports for malfunctions, injuries, or deaths by device name, model number, or product code |
| `get_device_mdr_narratives` | Retrieve MedWatch MDR event descriptions and manufacturer evaluation narratives for a device or manufacturer |

## Client configuration

Add the remote URL to Claude Desktop, Cursor, or VS Code MCP settings.

```json
{
  "mcpServers": {
    "openfda-device-events": {
      "url": "https://openfda-device-events-mcp.lipmichal.workers.dev/mcp"
    }
  }
}
```

## Run locally over stdio

You can also run the server locally on Node 20 or newer over stdio.

```bash
npm install
npm run build
npm start
```

## Compliance and reliability

Every upstream request queries `api.fda.gov/device/event.json` with a polite `User-Agent` header (`mcpstamp-openfda-device-events/1.0.1 (hello@mcpstamp.com)`) and automatic retry on transient network or 5xx errors. Cloudflare edge caching applies only to HTTP 2xx responses, so upstream faults don't linger in cache. All five tools declare read-only, non-destructive, idempotent, open-world annotations, and the Worker negotiates future protocol versions down to the SDK version cleanly.

## More MCP servers and readiness check

This server belongs to the public MCP directory maintained by MCPStamp and Zovo.

- [Free live-data MCP directory](https://www.mcpstamp.com/free-servers/) with hosted keyless endpoints and client setup guides.
- [Free MCP readiness checker](https://www.mcpstamp.com/check/) to score any MCP server for Claude, ChatGPT, and registry submission.
- [MCP Readiness Audit ($490)](https://www.mcpstamp.com/services/#audit) for teams shipping a production server who want a hands-on security, schema, and store review.
- [Zovo Pro MCP Bundle ($39 one-time)](https://mcp.zovo.one/buy/bundle?src=gh.openfda-device-events-mcp) with hosted commercial servers and priority endpoints.
