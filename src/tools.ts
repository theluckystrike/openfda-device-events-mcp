// Tool registry shared by the stdio and Cloudflare Worker entries.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import {
  getDeviceEventByReportNumber,
  getDeviceMdrNarratives,
  getManufacturerDeviceStats,
  InputError,
  REPO,
  searchDeviceEvents,
  searchDeviceMalfunctions,
} from './core.js';
import type { FetchText } from './types.js';

export const VERSION = '1.0.1';

export const META = {
  alias: 'openfda-device-events',
  metaDescription:
    'Live OpenFDA MAUDE medical device adverse event reports, manufacturer statistics, device malfunctions, and MDR narratives over MCP.',
  intro:
    'Live OpenFDA MAUDE medical device adverse event lookup for regulatory affairs, medtech post-market surveillance, and clinical safety teams.',
};

export const TOOL_INFO = [
  {
    name: 'search_device_events',
    blurb: 'Search FDA MAUDE medical device adverse event reports by brand name, generic name, manufacturer, or event type.',
  },
  {
    name: 'get_device_event_by_report_number',
    blurb: 'Fetch full FDA MAUDE event details, device class, patient outcomes, and MDR narratives by report number.',
  },
  {
    name: 'get_manufacturer_device_stats',
    blurb: 'Aggregate top FDA MAUDE counts by manufacturer, generic device name, event type, or product code.',
  },
  {
    name: 'search_device_malfunctions',
    blurb: 'Filter FDA MAUDE reports for device malfunctions, injuries, or deaths by device name, model, or FDA product code.',
  },
  {
    name: 'get_device_mdr_narratives',
    blurb: 'Retrieve MedWatch MDR event descriptions and manufacturer evaluation narratives for a device or manufacturer.',
  },
];

const RO = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true } as const;

function ok(data: Record<string, unknown> & { summary: string }) {
  return {
    content: [{ type: 'text' as const, text: `${data.summary}\n\n${JSON.stringify(data, null, 2)}` }],
    structuredContent: data,
  };
}

function fail(e: unknown) {
  const msg = e instanceof Error ? e.message : String(e);
  return {
    isError: true,
    content: [{ type: 'text' as const, text: `${e instanceof InputError ? 'Error' : 'Upstream OpenFDA API error'}: ${msg}` }],
  };
}

const wrap = <A>(fn: (a: A) => Promise<Record<string, unknown> & { summary: string }>) => async (a: A) => {
  try {
    return ok(await fn(a));
  } catch (e) {
    return fail(e);
  }
};

export function createServer(fetchText: FetchText): McpServer {
  const server = new McpServer({ name: REPO, version: VERSION });

  server.registerTool(
    'search_device_events',
    {
      title: 'Search FDA MAUDE medical device adverse events',
      description:
        'Search OpenFDA MAUDE medical device adverse event reports by brand name, generic device name, manufacturer, and optional event type.',
      inputSchema: {
        query: z.string().min(2).describe('Device brand name, generic name, or manufacturer (e.g. "Medtronic", "infusion pump", "pacemaker").'),
        field: z
          .enum(['any', 'brand_name', 'generic_name', 'manufacturer'])
          .optional()
          .describe('Target field: "any" (default), "brand_name", "generic_name", or "manufacturer".'),
        event_type: z
          .enum(['Death', 'Injury', 'Malfunction', 'Other'])
          .optional()
          .describe('Optional FDA MAUDE event type filter.'),
        limit: z.number().int().min(1).max(25).optional().describe('Max reports to return (default 5).'),
      },
      annotations: { title: 'Search FDA MAUDE medical device adverse events', ...RO },
    },
    wrap((a: any) => searchDeviceEvents(fetchText, a))
  );

  server.registerTool(
    'get_device_event_by_report_number',
    {
      title: 'Get FDA MAUDE device event by report number',
      description:
        'Fetch full FDA MAUDE adverse event details including device class, specialty, patient outcomes, and MDR text by report_number.',
      inputSchema: {
        report_number: z.string().min(3).describe('FDA MAUDE report number (e.g. "2182208-2023-00001").'),
      },
      annotations: { title: 'Get FDA MAUDE device event by report number', ...RO },
    },
    wrap((a: any) => getDeviceEventByReportNumber(fetchText, a))
  );

  server.registerTool(
    'get_manufacturer_device_stats',
    {
      title: 'Get FDA MAUDE manufacturer and device statistics',
      description:
        'Aggregate FDA MAUDE adverse event counts grouped by manufacturer, generic device name, event type, or FDA product code.',
      inputSchema: {
        group_by: z
          .enum(['manufacturer', 'generic_name', 'event_type', 'product_code'])
          .optional()
          .describe('Aggregation dimension (default "manufacturer").'),
        query: z.string().optional().describe('Optional device or manufacturer search filter.'),
        limit: z.number().int().min(1).max(25).optional().describe('Max aggregation buckets to return (default 10).'),
      },
      annotations: { title: 'Get FDA MAUDE manufacturer and device statistics', ...RO },
    },
    wrap((a: any) => getManufacturerDeviceStats(fetchText, a))
  );

  server.registerTool(
    'search_device_malfunctions',
    {
      title: 'Search FDA MAUDE device malfunctions and injuries',
      description:
        'Search FDA MAUDE reports filtered by severity (Malfunction, Injury, or Death), device name or model number, and optional FDA product code.',
      inputSchema: {
        device_query: z.string().min(2).describe('Device brand, generic name, or model number (e.g. "insulin pump", "stent").'),
        severity: z
          .enum(['Malfunction', 'Injury', 'Death'])
          .optional()
          .describe('Severity event type (default "Malfunction").'),
        product_code: z.string().optional().describe('Optional 3-letter FDA product code (e.g. "FRN", "LZG").'),
        limit: z.number().int().min(1).max(25).optional().describe('Max reports to return (default 5).'),
      },
      annotations: { title: 'Search FDA MAUDE device malfunctions and injuries', ...RO },
    },
    wrap((a: any) => searchDeviceMalfunctions(fetchText, a))
  );

  server.registerTool(
    'get_device_mdr_narratives',
    {
      title: 'Get FDA MAUDE MDR narrative texts',
      description:
        'Retrieve MedWatch MDR event descriptions and manufacturer evaluation narratives for a medical device or manufacturer.',
      inputSchema: {
        device_or_manufacturer: z.string().min(2).describe('Device name or manufacturer (e.g. "Dexcom", "pacemaker").'),
        limit: z.number().int().min(1).max(15).optional().describe('Max narrative records to return (default 5).'),
      },
      annotations: { title: 'Get FDA MAUDE MDR narrative texts', ...RO },
    },
    wrap((a: any) => getDeviceMdrNarratives(fetchText, a))
  );

  return server;
}
