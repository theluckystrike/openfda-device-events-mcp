// Pure domain logic for OpenFDA Medical Device Adverse Events (MAUDE) API (https://api.fda.gov/device/event.json).
import type { FetchText } from './types.js';

export const REPO = 'openfda-device-events-mcp';
export const BUNDLE_URL = `https://mcp.zovo.one/buy/bundle?src=gh.${REPO}`;
export const CHECK_URL = 'https://www.mcpstamp.com/check/';
export const SERVICES_URL = 'https://www.mcpstamp.com/services/#audit';
export const FREE_SERVERS_URL = 'https://www.mcpstamp.com/free-servers/';

export const OPENFDA_DEVICE_EVENT_BASE = 'https://api.fda.gov/device/event.json';

export class InputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InputError';
  }
}

interface DeviceInfo {
  brand_name?: string;
  generic_name?: string;
  manufacturer_d_name?: string;
  model_number?: string;
  catalog_number?: string;
  device_report_product_code?: string;
  implant_flag?: string;
  openfda?: {
    device_name?: string;
    device_class?: string;
    medical_specialty_description?: string;
    regulation_number?: string;
  };
}

interface MdrText {
  text_type_code?: string;
  text?: string;
}

interface DeviceEventRecord {
  report_number?: string;
  mdr_report_key?: string;
  event_type?: string;
  date_received?: string;
  date_of_event?: string;
  report_date?: string;
  event_location?: string;
  adverse_event_flag?: string;
  product_problem_flag?: string;
  pma_pmn_number?: string;
  manufacturer_name?: string;
  type_of_report?: string[];
  device?: DeviceInfo[];
  mdr_text?: MdrText[];
  patient?: Array<{ sequence_number_outcome?: string[] }>;
}

interface OpenFdaResponse {
  meta?: { results?: { total?: number; limit?: number; skip?: number } };
  results?: DeviceEventRecord[];
}

interface OpenFdaCountResponse {
  results?: Array<{ term: string; count: number }>;
}

function sanitizeTerm(raw: string): string {
  return raw.trim().replace(/["\\]/g, '');
}

function truncateText(text: string | undefined, maxLen = 900): string | null {
  if (!text) return null;
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return null;
  return cleaned.length > maxLen ? `${cleaned.slice(0, maxLen)}...` : cleaned;
}

function summarizeEvent(rec: DeviceEventRecord) {
  const dev = rec.device?.[0];
  const narratives = (rec.mdr_text ?? [])
    .map((m) => ({
      type: m.text_type_code ?? 'Narrative',
      text: truncateText(m.text, 600),
    }))
    .filter((m) => m.text);
  const outcomes = (rec.patient ?? []).flatMap((p) => p.sequence_number_outcome ?? []);

  return {
    report_number: rec.report_number ?? null,
    mdr_report_key: rec.mdr_report_key ?? null,
    event_type: rec.event_type ?? null,
    date_received: rec.date_received ?? null,
    date_of_event: rec.date_of_event ?? null,
    adverse_event_flag: rec.adverse_event_flag ?? null,
    product_problem_flag: rec.product_problem_flag ?? null,
    pma_pmn_number: rec.pma_pmn_number ?? null,
    brand_name: dev?.brand_name ?? null,
    generic_name: dev?.generic_name ?? null,
    manufacturer: dev?.manufacturer_d_name ?? rec.manufacturer_name ?? null,
    model_number: dev?.model_number ?? null,
    product_code: dev?.device_report_product_code ?? null,
    device_class: dev?.openfda?.device_class ?? null,
    medical_specialty: dev?.openfda?.medical_specialty_description ?? null,
    patient_outcomes: [...new Set(outcomes)],
    narratives,
  };
}

async function queryOpenFda(fetchText: FetchText, search: string, limit: number): Promise<OpenFdaResponse> {
  const url = `${OPENFDA_DEVICE_EVENT_BASE}?search=${encodeURIComponent(search)}&limit=${limit}`;
  try {
    const raw = await fetchText(url, { cacheTtl: 1800 });
    return JSON.parse(raw) as OpenFdaResponse;
  } catch (e) {
    if (e instanceof Error && /HTTP 404/.test(e.message)) {
      return { meta: { results: { total: 0 } }, results: [] };
    }
    throw e;
  }
}

export async function searchDeviceEvents(
  fetchText: FetchText,
  args: { query: string; field?: 'any' | 'brand_name' | 'generic_name' | 'manufacturer'; event_type?: 'Death' | 'Injury' | 'Malfunction' | 'Other'; limit?: number }
) {
  const q = sanitizeTerm(args.query);
  if (q.length < 2) throw new InputError('query must be at least 2 characters.');
  const limit = Math.min(Math.max(args.limit ?? 5, 1), 25);
  const field = args.field ?? 'any';

  let clause: string;
  if (field === 'brand_name') clause = `device.brand_name:"${q}"`;
  else if (field === 'generic_name') clause = `device.generic_name:"${q}"`;
  else if (field === 'manufacturer') clause = `device.manufacturer_d_name:"${q}"`;
  else clause = `(device.brand_name:"${q}" OR device.generic_name:"${q}" OR device.manufacturer_d_name:"${q}")`;

  if (args.event_type) {
    clause = `${clause} AND event_type:"${args.event_type}"`;
  }

  const data = await queryOpenFda(fetchText, clause, limit);
  const total = data.meta?.results?.total ?? 0;
  const events = (data.results ?? []).map(summarizeEvent);

  return {
    summary: `Found ${total} FDA MAUDE device event report(s) for "${q}" (returned ${events.length}).`,
    query: q,
    field,
    event_type: args.event_type ?? null,
    total_matches: total,
    returned: events.length,
    events,
  };
}

export async function getDeviceEventByReportNumber(
  fetchText: FetchText,
  args: { report_number: string }
) {
  const num = sanitizeTerm(args.report_number);
  if (!/^[A-Za-z0-9\-/]+$/.test(num)) {
    throw new InputError('report_number must contain only alphanumeric characters, hyphens, or slashes.');
  }
  const data = await queryOpenFda(fetchText, `report_number:"${num}"`, 1);
  const rec = data.results?.[0];
  if (!rec) {
    return {
      summary: `No FDA MAUDE device event found for report number ${num}.`,
      found: false,
      report_number: num,
      event: null,
    };
  }
  const event = summarizeEvent(rec);
  return {
    summary: `Retrieved FDA MAUDE report ${num} (${event.event_type ?? 'Unknown event'}) for ${event.brand_name ?? event.generic_name ?? 'device'}.`,
    found: true,
    report_number: num,
    event,
  };
}

export async function getManufacturerDeviceStats(
  fetchText: FetchText,
  args: { group_by?: 'manufacturer' | 'generic_name' | 'event_type' | 'product_code'; query?: string; limit?: number }
) {
  const groupBy = args.group_by ?? 'manufacturer';
  const limit = Math.min(Math.max(args.limit ?? 10, 1), 25);
  const fieldMap: Record<string, string> = {
    manufacturer: 'device.manufacturer_d_name.exact',
    generic_name: 'device.generic_name.exact',
    event_type: 'event_type.exact',
    product_code: 'device.device_report_product_code.exact',
  };
  const countField = fieldMap[groupBy];
  const params = new URLSearchParams({ count: countField, limit: String(limit) });
  if (args.query && sanitizeTerm(args.query).length >= 2) {
    const q = sanitizeTerm(args.query);
    params.set('search', `(device.brand_name:"${q}" OR device.generic_name:"${q}" OR device.manufacturer_d_name:"${q}")`);
  }
  const url = `${OPENFDA_DEVICE_EVENT_BASE}?${params.toString()}`;
  let buckets: Array<{ term: string; count: number }> = [];
  try {
    const raw = await fetchText(url, { cacheTtl: 3600 });
    const parsed = JSON.parse(raw) as OpenFdaCountResponse;
    buckets = parsed.results ?? [];
  } catch (e) {
    if (!(e instanceof Error && /HTTP 404/.test(e.message))) throw e;
  }

  return {
    summary: `Retrieved top ${buckets.length} FDA MAUDE aggregation bucket(s) grouped by ${groupBy}${args.query ? ` for "${args.query}"` : ''}.`,
    group_by: groupBy,
    query: args.query ?? null,
    buckets,
  };
}

export async function searchDeviceMalfunctions(
  fetchText: FetchText,
  args: { device_query: string; severity?: 'Malfunction' | 'Injury' | 'Death'; product_code?: string; limit?: number }
) {
  const q = sanitizeTerm(args.device_query);
  if (q.length < 2) throw new InputError('device_query must be at least 2 characters.');
  const severity = args.severity ?? 'Malfunction';
  const limit = Math.min(Math.max(args.limit ?? 5, 1), 25);

  const clauses = [
    `(device.brand_name:"${q}" OR device.generic_name:"${q}" OR device.model_number:"${q}")`,
    `event_type:"${severity}"`,
  ];
  if (args.product_code) {
    const code = sanitizeTerm(args.product_code).toUpperCase();
    if (!/^[A-Z0-9]{2,6}$/.test(code)) throw new InputError('product_code must be 2 to 6 alphanumeric characters.');
    clauses.push(`device.device_report_product_code:"${code}"`);
  }

  const data = await queryOpenFda(fetchText, clauses.join(' AND '), limit);
  const total = data.meta?.results?.total ?? 0;
  const events = (data.results ?? []).map(summarizeEvent);

  return {
    summary: `Found ${total} FDA MAUDE ${severity} report(s) for "${q}" (returned ${events.length}).`,
    device_query: q,
    severity,
    product_code: args.product_code ?? null,
    total_matches: total,
    returned: events.length,
    events,
  };
}

export async function getDeviceMdrNarratives(
  fetchText: FetchText,
  args: { device_or_manufacturer: string; limit?: number }
) {
  const q = sanitizeTerm(args.device_or_manufacturer);
  if (q.length < 2) throw new InputError('device_or_manufacturer must be at least 2 characters.');
  const limit = Math.min(Math.max(args.limit ?? 5, 1), 15);
  const search = `(device.brand_name:"${q}" OR device.generic_name:"${q}" OR device.manufacturer_d_name:"${q}") AND _exists_:mdr_text.text`;

  const data = await queryOpenFda(fetchText, search, limit);
  const total = data.meta?.results?.total ?? 0;
  const records = (data.results ?? []).map((rec) => {
    const dev = rec.device?.[0];
    return {
      report_number: rec.report_number ?? null,
      event_type: rec.event_type ?? null,
      date_received: rec.date_received ?? null,
      brand_name: dev?.brand_name ?? null,
      manufacturer: dev?.manufacturer_d_name ?? rec.manufacturer_name ?? null,
      narratives: (rec.mdr_text ?? [])
        .map((m) => ({ type: m.text_type_code ?? 'Narrative', text: truncateText(m.text, 1000) }))
        .filter((m) => m.text),
    };
  });

  return {
    summary: `Retrieved ${records.length} FDA MAUDE MDR narrative record(s) out of ${total} matches for "${q}".`,
    query: q,
    total_matches: total,
    returned: records.length,
    records,
  };
}
