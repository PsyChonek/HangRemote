// In-memory implementation of the HangRemote API contract (docs/API.md) with demo jobs.
// Usage: npm run mock   then install plugins/demo.json in the app.
import { createServer } from 'node:http';
import { Cron } from 'croner';

const PORT = Number(process.env.PORT ?? 5180);
const PREFIX = '/api/v1';
const PAUSED_CRON = '0 0 31 2 *';

const WINDOWS_ZONES = { 'Central Europe Standard Time': 'Europe/Prague', UTC: 'UTC' };

const metadataOptions = [
  {
    name: 'DisableConcurrentExecution',
    description: 'Seconds the next run waits for the previous one to finish before failing.',
    valueType: 'int',
    defaultValue: '120',
    example: '120',
  },
  {
    name: 'RetryAttempts',
    description: 'Number of retries when the job fails. 0 disables retries.',
    valueType: 'int',
    defaultValue: '10',
    example: '0',
  },
  {
    name: 'FailOnErrorStatus',
    description: 'When true, a non-success HTTP status from the job endpoint fails the job.',
    valueType: 'bool',
    defaultValue: 'false',
    example: 'true',
  },
  {
    name: 'Tenant',
    description: 'Tenant shown in the dashboard job name.',
    valueType: 'string',
    example: 'acme',
  },
];

let nextId = 1;
const jobs = new Map();

function addJob(job) {
  const jobId = nextId++;
  jobs.set(jobId, { jobId, data: [], metadata: [], timeZoneId: 'UTC', ...job });
}

addJob({
  displayName: 'Nightly invoice export',
  jobType: 'Billing.ExportInvoices',
  cronExpression: '0 2 * * *',
  timeZoneId: 'Central Europe Standard Time',
  data: [
    { name: 'Url', value: '/billing/export', jobDataType: 'post' },
    { name: 'Format', value: 'csv', jobDataType: 'post' },
  ],
  metadata: [
    { name: 'RetryAttempts', value: '3' },
    { name: 'Tenant', value: 'acme' },
  ],
});
addJob({
  displayName: 'Send reminder emails',
  jobType: 'Mail.SendReminders',
  cronExpression: '*/15 * * * *',
  data: [{ name: 'BatchSize', value: '200', jobDataType: 'get' }],
  metadata: [{ name: 'DisableConcurrentExecution', value: '300' }],
});
addJob({
  displayName: 'Weekly usage report',
  jobType: 'Reports.WeeklyUsage',
  cronExpression: '0 7 * * 1',
  timeZoneId: 'Central Europe Standard Time',
  data: [{ name: 'Recipients', value: 'ops@example.com', jobDataType: 'post' }],
  metadata: [{ name: 'FailOnErrorStatus', value: 'true' }],
});
addJob({
  displayName: 'Clean temporary files',
  jobType: 'Maintenance.CleanTemp',
  cronExpression: '30 3 * * *',
  data: [{ name: 'OlderThanDays', value: '7', jobDataType: 'get' }],
});
addJob({
  displayName: 'Sync CRM contacts',
  jobType: 'Crm.SyncContacts',
  cronExpression: PAUSED_CRON,
  data: [{ name: 'Since', value: 'lastRun', jobDataType: 'get' }],
  metadata: [
    { name: '_originalCron', value: '0 */4 * * *' },
    { name: 'Tenant', value: 'acme' },
  ],
});
addJob({
  displayName: 'Rebuild search index',
  jobType: 'Search.RebuildIndex',
  cronExpression: '0 1 1 * *',
  metadata: [{ name: 'RetryAttempts', value: '0' }],
});

function nextExecution(job) {
  try {
    const timezone = WINDOWS_ZONES[job.timeZoneId] ?? job.timeZoneId;
    return new Cron(job.cronExpression, { timezone, paused: true }).nextRun()?.toISOString();
  } catch {
    return undefined;
  }
}

function send(res, statusCode, data, message = null) {
  res.writeHead(statusCode, { 'Content-Type': 'application/json' });
  res.end(
    JSON.stringify({
      isSuccess: statusCode < 400,
      message,
      data,
      validationMessages: null,
      logId: null,
      statusCode,
    }),
  );
}

async function readBody(req) {
  let raw = '';
  for await (const chunk of req) raw += chunk;
  return raw ? JSON.parse(raw) : {};
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const path = url.pathname.startsWith(PREFIX) ? url.pathname.slice(PREFIX.length) : null;
  const parts = path?.split('/').filter(Boolean) ?? [];
  const id = Number(parts[1]);
  console.log(req.method, url.pathname);

  try {
    if (parts[0] === 'recurringJob') {
      if (req.method === 'GET' && parts.length === 1) {
        return send(
          res,
          200,
          [...jobs.values()].map(({ jobId, displayName, jobType }) => ({
            jobId,
            displayName,
            jobType,
          })),
        );
      }
      if (req.method === 'GET' && parts[1] === 'metadata-options') {
        return send(res, 200, metadataOptions);
      }
      if (req.method === 'POST' && parts.length === 1) {
        const body = await readBody(req);
        addJob(body);
        return send(res, 200, { jobId: nextId - 1 });
      }
      const job = jobs.get(id);
      if (!job) return send(res, 404, null, 'Job not found');
      if (req.method === 'GET' && parts[2] === 'trigger') return send(res, 200, { jobId: id });
      if (req.method === 'GET')
        return send(res, 200, { ...job, nextExecution: nextExecution(job) });
      if (req.method === 'PUT') {
        jobs.set(id, { ...job, ...(await readBody(req)), jobId: id });
        return send(res, 200, { jobId: id });
      }
      if (req.method === 'DELETE') {
        jobs.delete(id);
        return send(res, 200, null);
      }
    }
    if (parts[0] === 'jobData' && req.method === 'PUT') {
      const body = await readBody(req);
      const job = jobs.get(body.jobId);
      if (!job) return send(res, 404, null, 'Job not found');
      jobs.set(job.jobId, { ...job, data: body.data ?? [], metadata: body.metadata ?? [] });
      return send(res, 200, null);
    }
    send(res, 404, null, 'Not found');
  } catch (e) {
    send(res, 500, null, String(e));
  }
});

server.listen(PORT, () => console.log(`Mock API on http://localhost:${PORT}${PREFIX}`));
