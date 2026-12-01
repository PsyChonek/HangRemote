# HangRemote API contract

HangRemote does not talk to Hangfire directly. It talks to a small REST API that sits next to
your Hangfire server and manages recurring jobs. This document describes that API, so you can
implement it in your own service. [`scripts/mock-api.mjs`](../scripts/mock-api.mjs) is a complete
in-memory implementation you can read alongside it.

All paths are relative to the environment `baseUrl` from the plugin, for example
`https://jobs.example.com/api/v1`.

## Response envelope

Every endpoint returns JSON in the same envelope, with `Content-Type: application/json`:

```json
{
  "isSuccess": true,
  "message": null,
  "data": {},
  "validationMessages": null,
  "logId": null,
  "statusCode": 200
}
```

| Field                | Meaning                                                                  |
| -------------------- | ------------------------------------------------------------------------ |
| `isSuccess`          | `false` makes HangRemote show `message` as an error.                     |
| `message`            | Human readable error text, or `null`.                                    |
| `data`               | The payload described per endpoint below.                                |
| `validationMessages` | Optional list of `{ property, displayName }` shown next to the job form. |
| `logId`              | Optional server log id, ignored by the app.                              |
| `statusCode`         | The HTTP status, repeated for clients that only see the body.            |

## Types

```ts
interface RecurringJob {
  jobId: number;
  displayName: string;
  jobType: string; // what your server runs, e.g. "Billing.ExportInvoices"
  cronExpression: string; // 5 fields, or 6 with seconds first (Hangfire/Cronos syntax)
  timeZoneId: string; // Windows id ("Central Europe Standard Time") or IANA ("Europe/Prague")
  nextExecution?: string; // ISO 8601; treated as UTC when it has no offset
  lastExecution?: string;
  data?: JobDataItem[];
  metadata?: MetadataItem[];
}

interface JobDataItem {
  name: string;
  value: string;
  jobDataType: 'get' | 'post'; // how your job runner passes the value
}

interface MetadataItem {
  name: string;
  value: string;
}

interface MetadataOption {
  name: string;
  description?: string;
  valueType?: 'string' | 'int' | 'bool';
  defaultValue?: string;
  example?: string;
}
```

## Endpoints

| Method   | Path                             | Body               | `data`                |
| -------- | -------------------------------- | ------------------ | --------------------- |
| `GET`    | `/recurringJob`                  |                    | `RecurringJob[]` (\*) |
| `GET`    | `/recurringJob/{jobId}`          |                    | `RecurringJob`        |
| `POST`   | `/recurringJob`                  | `CreateJobPayload` | anything              |
| `PUT`    | `/recurringJob/{jobId}`          | `CreateJobPayload` | anything              |
| `DELETE` | `/recurringJob/{jobId}`          |                    | anything              |
| `GET`    | `/recurringJob/{jobId}/trigger`  |                    | anything              |
| `PUT`    | `/jobData`                       | `UpdateJobData`    | anything              |
| `GET`    | `metadataOptionsPath` (optional) |                    | `MetadataOption[]`    |

(\*) The list may return only `jobId`, `displayName` and `jobType`. HangRemote then loads each
job's details from `/recurringJob/{jobId}`.

```ts
interface CreateJobPayload {
  displayName: string;
  jobType: string;
  cronExpression: string;
  timeZoneId: string;
  data?: JobDataItem[];
  metadata?: MetadataItem[];
}

interface UpdateJobData {
  jobId: number;
  data: JobDataItem[];
  metadata: MetadataItem[];
}
```

The metadata options endpoint is optional. Point the plugin's `metadataOptionsPath` at it to get
descriptions, types and defaults in the Catalog and in the job form.

## Pausing

Hangfire has no pause for recurring jobs. HangRemote pauses a job by setting its cron to
`0 0 31 2 *` (31 February, which never comes) and stores the previous cron in the
`_originalCron` metadata key. Resuming restores it. Your server does not need to do anything
special, but it must keep metadata it does not recognise.

## Authentication

If the plugin declares `"auth": { "header": "X-Api-Key" }`, HangRemote sends that header with the
key the user saved for the environment. Keys live in the OS credential store and are only sent to
the origin they were saved for. Redirects to another origin are not followed.

## Hosting checklist

- Serve HTTPS. HangRemote sends API keys as plain headers.
- Protect the API. Anyone who can reach it can create, run and delete jobs.
- Return the envelope for errors too, including 400 and 404, so users see a useful message.
