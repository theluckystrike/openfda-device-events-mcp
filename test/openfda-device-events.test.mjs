import test from 'node:test';
import assert from 'node:assert/strict';
import {
  searchDeviceEvents,
  getDeviceEventByReportNumber,
  getManufacturerDeviceStats,
  searchDeviceMalfunctions,
  getDeviceMdrNarratives,
  InputError,
} from '../dist/core.js';
import { normalizeProtocolVersion } from '../dist/worker.js';

const sampleEvent = {
  report_number: '2182208-2025-00042',
  mdr_report_key: '19876543',
  event_type: 'Malfunction',
  date_received: '20250214',
  date_of_event: '20250130',
  adverse_event_flag: 'N',
  product_problem_flag: 'Y',
  pma_pmn_number: 'K182041',
  device: [
    {
      brand_name: 'MINIMED 780G',
      generic_name: 'INSULIN INFUSION PUMP',
      manufacturer_d_name: 'MEDTRONIC MINIMED',
      model_number: 'MMT-1885',
      device_report_product_code: 'OZO',
      openfda: {
        device_class: '3',
        medical_specialty_description: 'General Hospital',
      },
    },
  ],
  patient: [{ sequence_number_outcome: ['No Consequences Or Impact To Patient'] }],
  mdr_text: [
    {
      text_type_code: 'Description of Event or Problem',
      text: 'Pump displayed a motor error alarm during basal delivery.',
    },
  ],
};

const mockFetch = async () =>
  JSON.stringify({ meta: { results: { total: 1 } }, results: [sampleEvent] });

const mockCountFetch = async () =>
  JSON.stringify({ results: [{ term: 'MEDTRONIC MINIMED', count: 42010 }] });

test('searchDeviceEvents parses MAUDE metadata and device class', async () => {
  const res = await searchDeviceEvents(mockFetch, { query: 'Medtronic', field: 'manufacturer', event_type: 'Malfunction', limit: 3 });
  assert.equal(res.total_matches, 1);
  assert.equal(res.events[0].brand_name, 'MINIMED 780G');
  assert.equal(res.events[0].device_class, '3');
});

test('searchDeviceEvents handles OpenFDA 404 as empty list', async () => {
  const notFound = async () => {
    throw new Error('HTTP 404');
  };
  const res = await searchDeviceEvents(notFound, { query: 'nonexistentdevice999' });
  assert.equal(res.total_matches, 0);
  assert.deepEqual(res.events, []);
});

test('getDeviceEventByReportNumber retrieves record and validates format', async () => {
  const res = await getDeviceEventByReportNumber(mockFetch, { report_number: '2182208-2025-00042' });
  assert.equal(res.found, true);
  assert.equal(res.event?.product_code, 'OZO');
  await assert.rejects(() => getDeviceEventByReportNumber(mockFetch, { report_number: 'bad report!' }), InputError);
});

test('getManufacturerDeviceStats returns aggregation buckets', async () => {
  const res = await getManufacturerDeviceStats(mockCountFetch, { group_by: 'manufacturer', limit: 5 });
  assert.equal(res.buckets.length, 1);
  assert.equal(res.buckets[0].term, 'MEDTRONIC MINIMED');
});

test('searchDeviceMalfunctions filters by severity and validates product_code', async () => {
  const res = await searchDeviceMalfunctions(mockFetch, { device_query: 'insulin pump', severity: 'Malfunction', product_code: 'OZO' });
  assert.equal(res.returned, 1);
  await assert.rejects(() => searchDeviceMalfunctions(mockFetch, { device_query: 'pump', product_code: 'BAD!CODE' }), InputError);
});

test('getDeviceMdrNarratives extracts MedWatch narratives', async () => {
  const res = await getDeviceMdrNarratives(mockFetch, { device_or_manufacturer: 'Medtronic' });
  assert.equal(res.returned, 1);
  assert.match(res.records[0].narratives[0].text ?? '', /motor error/);
});

test('normalizeProtocolVersion clamps future protocol dates', () => {
  const req = new Request('https://example.com/mcp', {
    method: 'POST',
    headers: { 'mcp-protocol-version': '2026-07-28' },
  });
  const norm = normalizeProtocolVersion(req);
  assert.notEqual(norm.headers.get('mcp-protocol-version'), '2026-07-28');
});
