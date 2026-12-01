export interface ValidationMessage {
  resourceName: string | null;
  args: unknown;
  displayName: string;
  property: string;
}

export interface ApiResponse<T> {
  isSuccess: boolean;
  message: string | null;
  data: T;
  validationMessages: ValidationMessage[] | null;
  logId: number | null;
  statusCode: number;
}

export interface RecurringJob {
  jobId: number;
  displayName: string;
  jobType: string;
  cronExpression: string;
  timeZoneId: string;
  nextExecution?: string;
  lastExecution?: string;
  data?: JobDataItem[];
  metadata?: MetadataItem[];
}

export interface JobDataItem {
  name: string;
  value: string;
  jobDataType: 'get' | 'post';
}

export interface MetadataItem {
  name: string;
  value: string;
}

export interface MetadataOption {
  name: string;
  description?: string | null;
  valueType?: string | null;
  defaultValue?: string | null;
  example?: string | null;
}

export interface CreateJobPayload {
  displayName: string;
  jobType: string;
  cronExpression: string;
  timeZoneId: string;
  data?: JobDataItem[];
  metadata?: MetadataItem[];
}

export interface UpdateJobDataPayload {
  jobId: number;
  data: JobDataItem[];
  metadata?: MetadataItem[];
}

export type EnvironmentColor = 'gray' | 'blue' | 'green' | 'amber' | 'red' | 'purple';

export interface PluginEnvironment {
  id: string;
  name: string;
  baseUrl: string;
  color?: EnvironmentColor | null;
  production: boolean;
  dashboardUrl?: string | null;
}

export interface Plugin {
  id: string;
  name: string;
  description?: string | null;
  metadataOptionsPath?: string | null;
  auth?: { header: string; prefix?: string | null } | null;
  headers: Record<string, string>;
  environments: PluginEnvironment[];
}

export interface PluginEntry {
  file: string;
  plugin: Plugin | null;
  error: string | null;
}

export interface PluginsInfo {
  dir: string;
  entries: PluginEntry[];
}

/** The plugin environment a request goes to. */
export interface ApiTarget {
  pluginId: string;
  envId: string;
}

export interface ApiReply {
  status: number;
  contentType: string;
  body: string;
}

export interface UpdateInfo {
  current: string;
  latest: string;
  url: string;
  available: boolean;
}

export interface LogEntry {
  timestamp: string;
  level: string;
  source: string;
  message: string;
}
