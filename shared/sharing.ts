export interface SharingSource {
  id: string;
  kind: 'collection' | 'query';
  name: string;
  label: string;
  description?: string;
  patientDetails: boolean;
  disabledReason?: string;
  params?: Record<string, string | number>;
}

export interface SharingInfo {
  owner: string;
  access: { use: string[]; edit: string[] };
  groups: { id: string; name: string; blockedReason?: string }[];
  teamSources: SharingSource[];
  sources: SharingSource[];
  publishedVersion: { id: string; n: number } | null;
}

export interface ProspectLink {
  id: string;
  name: string;
  url: string;
  versionN: number;
  createdAt: string;
  expiresAt: string;
  revokedAt: string | null;
  opens: number;
  lastOpenedAt: string | null;
  sources: string[];
}
