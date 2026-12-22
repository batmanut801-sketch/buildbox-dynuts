import { unzipSync } from "fflate";
import type { WorkflowRun } from "@/store/types";

const API = "https://api.github.com";

export class GitHubError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export interface RepoSummary {
  fullName: string;
  private: boolean;
  defaultBranch: string;
  description: string | null;
}

export interface Conditional<T> {
  notModified: boolean;
  data: T | null;
  etag: string | null;
}

async function request(token: string, path: string, init: RequestInit & { etag?: string | null } = {}) {
  const { etag, ...rest } = init;
  let res: Response;
  try {
    res = await fetch(path.startsWith("http") ? path : `${API}${path}`, {
      ...rest,
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${token}`,
        "X-GitHub-Api-Version": "2022-11-28",
        ...(rest.body ? { "Content-Type": "application/json" } : {}),
        ...(etag ? { "If-None-Match": etag } : {}),
        ...(rest.headers ?? {}),
      },
    });
  } catch {
    throw new GitHubError("Could not reach GitHub. Check your connection.", 0);
  }
  if (res.status === 304) return res;
  if (!res.ok) {
    let msg = res.statusText;
    try {
      msg = ((await res.json()) as { message?: string }).message ?? msg;
    } catch {
      /* body not JSON */
    }
    if (res.status === 401) msg = "GitHub rejected the key. Update it in Settings.";
    else if (res.status === 403 && res.headers.get("x-ratelimit-remaining") === "0") {
      const reset = Number(res.headers.get("x-ratelimit-reset") ?? 0) * 1000;
      msg = `GitHub rate limit reached${reset ? `; try again after ${new Date(reset).toLocaleTimeString()}` : ""}.`;
    }
    throw new GitHubError(msg, res.status);
  }
  return res;
}

const json = async <T,>(res: Response) => (await res.json()) as T;
const b64enc = (s: string) => {
  const bytes = new TextEncoder().encode(s);
  let bin = "";
  bytes.forEach((b) => {
    bin += String.fromCharCode(b);
  });
  return btoa(bin);
};
const b64dec = (s: string) => {
  const bin = atob(s.replace(/\n/g, ""));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
};

export async function getViewer(token: string): Promise<string> {
  return (await json<{ login: string }>(await request(token, "/user"))).login;
}

export async function listRepos(token: string): Promise<RepoSummary[]> {
  const res = await request(token, "/user/repos?per_page=100&sort=updated&affiliation=owner,collaborator");
  const data = await json<{ full_name: string; private: boolean; default_branch: string; description: string | null }[]>(res);
  return data.map((r) => ({ fullName: r.full_name, private: r.private, defaultBranch: r.default_branch, description: r.description }));
}

export async function createRepo(token: string, name: string, isPrivate: boolean): Promise<RepoSummary> {
  const res = await request(token, "/user/repos", {
    method: "POST",
    body: JSON.stringify({ name, private: isPrivate, auto_init: true }),
  });
  const r = await json<{ full_name: string; private: boolean; default_branch: string; description: string | null }>(res);
  return { fullName: r.full_name, private: r.private, defaultBranch: r.default_branch, description: r.description };
}

export async function deleteRepo(token: string, repo: string): Promise<void> {
  try {
    await request(token, `/repos/${repo}`, { method: "DELETE" });
  } catch (e) {
    if (e instanceof GitHubError && e.status === 403) {
      throw new GitHubError("GitHub did not allow deleting this repository. The key needs the delete_repo permission and admin rights on it.", 403);
    }
    throw e;
  }
}

export async function getBranchHead(token: string, repo: string, branch: string, etag?: string | null): Promise<Conditional<string>> {
  const res = await request(token, `/repos/${repo}/commits/${encodeURIComponent(branch)}`, {
    etag,
    headers: { Accept: "application/vnd.github.sha" },
  });
  if (res.status === 304) return { notModified: true, data: null, etag: etag ?? null };
  return { notModified: false, data: (await res.text()).trim(), etag: res.headers.get("etag") };
}

export async function fetchFiles(token: string, repo: string, ref: string): Promise<{ sha: string; files: Record<string, string> }> {
  const commit = await json<{ sha: string; commit: { tree: { sha: string } } }>(
    await request(token, `/repos/${repo}/commits/${encodeURIComponent(ref)}`)
  );
  const tree = await json<{ tree: { path: string; type: string; size?: number; sha: string }[]; truncated: boolean }>(
    await request(token, `/repos/${repo}/git/trees/${commit.commit.tree.sha}?recursive=1`)
  );
  const files: Record<string, string> = {};
  const wanted = tree.tree.filter((t) => t.type === "blob" && (t.size ?? 0) < 200_000);
  for (const t of wanted.slice(0, 80)) {
    const blob = await json<{ content: string; encoding: string }>(await request(token, `/repos/${repo}/git/blobs/${t.sha}`));
    if (blob.encoding !== "base64") continue;
    try {
      const text = b64dec(blob.content);
      if (!text.includes("\u0000")) files[t.path] = text;
    } catch {
      /* skip binary */
    }
  }
  return { sha: commit.sha, files };
}

/** Commits all changes (adds, edits, deletions) as one commit on the branch. */
export async function pushFiles(
  token: string,
  repo: string,
  branch: string,
  files: Record<string, string>,
  base: Record<string, string>,
  message: string
): Promise<string> {
  let parentSha: string | null = null;
  let baseTree: string | null = null;
  try {
    const head = await json<{ sha: string; commit: { tree: { sha: string } } }>(
      await request(token, `/repos/${repo}/commits/${encodeURIComponent(branch)}`)
    );
    parentSha = head.sha;
    baseTree = head.commit.tree.sha;
  } catch (e) {
    if (!(e instanceof GitHubError) || (e.status !== 404 && e.status !== 422)) throw e;
  }
  const entries: { path: string; mode: string; type: string; sha: string | null }[] = [];
  for (const [path, content] of Object.entries(files)) {
    if (base[path] === content) continue;
    const blob = await json<{ sha: string }>(
      await request(token, `/repos/${repo}/git/blobs`, { method: "POST", body: JSON.stringify({ content: b64enc(content), encoding: "base64" }) })
    );
    entries.push({ path, mode: "100644", type: "blob", sha: blob.sha });
  }
  for (const path of Object.keys(base)) if (!(path in files)) entries.push({ path, mode: "100644", type: "blob", sha: null });
  if (entries.length === 0 && parentSha) return parentSha;
  const tree = await json<{ sha: string }>(
    await request(token, `/repos/${repo}/git/trees`, { method: "POST", body: JSON.stringify({ base_tree: baseTree ?? undefined, tree: entries }) })
  );
  const commit = await json<{ sha: string }>(
    await request(token, `/repos/${repo}/git/commits`, {
      method: "POST",
      body: JSON.stringify({ message, tree: tree.sha, parents: parentSha ? [parentSha] : [] }),
    })
  );
  if (parentSha) {
    await request(token, `/repos/${repo}/git/refs/heads/${encodeURIComponent(branch)}`, { method: "PATCH", body: JSON.stringify({ sha: commit.sha }) });
  } else {
    await request(token, `/repos/${repo}/git/refs`, { method: "POST", body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: commit.sha }) });
  }
  return commit.sha;
}

interface RawRun {
  id: number; run_number: number; display_title: string; status: string; conclusion: string | null;
  head_branch: string; head_sha: string; event: string; created_at: string; run_started_at: string | null;
  updated_at: string; html_url: string;
}
const mapRun = (r: RawRun): WorkflowRun => ({
  id: r.id, runNumber: r.run_number, title: r.display_title, status: r.status, conclusion: r.conclusion,
  branch: r.head_branch, sha: r.head_sha, event: r.event, createdAt: r.created_at, startedAt: r.run_started_at,
  updatedAt: r.updated_at, htmlUrl: r.html_url,
});

export async function listRuns(token: string, repo: string, etag?: string | null): Promise<Conditional<WorkflowRun[]>> {
  const res = await request(token, `/repos/${repo}/actions/runs?per_page=30`, { etag });
  if (res.status === 304) return { notModified: true, data: null, etag: etag ?? null };
  const body = await json<{ workflow_runs: RawRun[] }>(res);
  return { notModified: false, data: body.workflow_runs.map(mapRun), etag: res.headers.get("etag") };
}

export async function dispatchBuild(token: string, repo: string, branch: string): Promise<void> {
  await request(token, `/repos/${repo}/actions/workflows/Build.yml/dispatches`, { method: "POST", body: JSON.stringify({ ref: branch }) });
}

export async function cancelRun(token: string, repo: string, runId: number): Promise<void> {
  await request(token, `/repos/${repo}/actions/runs/${runId}/cancel`, { method: "POST" });
}

export interface JobStep { name: string; status: string; conclusion: string | null; number: number; startedAt: string | null; completedAt: string | null }
export interface RunJob { id: number; name: string; status: string; conclusion: string | null; steps: JobStep[]; startedAt: string | null; completedAt: string | null }

interface RawStep { name: string; status: string; conclusion: string | null; number: number; started_at?: string | null; completed_at?: string | null }

export async function listJobs(token: string, repo: string, runId: number): Promise<RunJob[]> {
  const body = await json<{ jobs: { id: number; name: string; status: string; conclusion: string | null; started_at?: string | null; completed_at?: string | null; steps?: RawStep[] }[] }>(
    await request(token, `/repos/${repo}/actions/runs/${runId}/jobs`)
  );
  return body.jobs.map((j) => ({ id: j.id, name: j.name, status: j.status, conclusion: j.conclusion, startedAt: j.started_at ?? null, completedAt: j.completed_at ?? null,
    steps: (j.steps ?? []).map((st) => ({ name: st.name, status: st.status, conclusion: st.conclusion, number: st.number, startedAt: st.started_at ?? null, completedAt: st.completed_at ?? null })),
  }));
}

export async function getJobLog(token: string, repo: string, jobId: number): Promise<string> {
  const res = await request(token, `/repos/${repo}/actions/jobs/${jobId}/logs`);
  return res.text();
}

export interface Artifact { id: number; name: string; sizeInBytes: number; expired: boolean }
export async function listArtifacts(token: string, repo: string, runId: number): Promise<Artifact[]> {
  const body = await json<{ artifacts: { id: number; name: string; size_in_bytes: number; expired: boolean }[] }>(
    await request(token, `/repos/${repo}/actions/runs/${runId}/artifacts`)
  );
  return body.artifacts.map((a) => ({ id: a.id, name: a.name, sizeInBytes: a.size_in_bytes, expired: a.expired }));
}

/** Downloads an artifact zip and extracts its .dylib files. */
export async function downloadArtifact(token: string, repo: string, artifactId: number): Promise<{ name: string; bytes: Uint8Array }[]> {
  const res = await request(token, `/repos/${repo}/actions/artifacts/${artifactId}/zip`);
  const zip = unzipSync(new Uint8Array(await res.arrayBuffer()));
  return Object.entries(zip)
    .filter(([n]) => n.endsWith(".dylib"))
    .map(([name, bytes]) => ({ name: name.split("/").pop() ?? name, bytes }));
}

export const runDurationSeconds = (r: WorkflowRun): number | null => {
  if (!r.startedAt) return null;
  if (r.status !== "completed") return Math.max(0, Math.round((Date.now() - Date.parse(r.startedAt)) / 1000));
  return Math.max(0, Math.round((Date.parse(r.updatedAt) - Date.parse(r.startedAt)) / 1000));
};
export const formatDuration = (s: number | null): string => (s === null ? "—" : s >= 60 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${s}s`);

/** Seconds a job or step took (or has been running); null before it starts. */
export const spanSeconds = (startedAt: string | null, completedAt: string | null): number | null => {
  if (!startedAt) return null;
  const end = completedAt ? Date.parse(completedAt) : Date.now();
  return Math.max(0, Math.round((end - Date.parse(startedAt)) / 1000));
};

/** Picks the lines of a job log that were written while a step ran (log lines carry timestamps). */
export function sliceStepLog(log: string, step: JobStep): string {
  if (!step.startedAt) return "";
  const from = Math.floor(Date.parse(step.startedAt) / 1000) * 1000;
  const to = step.completedAt ? Math.ceil(Date.parse(step.completedAt) / 1000) * 1000 + 999 : Number.POSITIVE_INFINITY;
  const out: string[] = [];
  let inside = false;
  for (const line of log.split("\n")) {
    const m = /^(\d{4}-\d\d-\d\dT[\d:.]+Z) ?(.*)$/.exec(line);
    if (m) {
      const ts = Date.parse(m[1]);
      inside = ts >= from && ts <= to;
      if (inside) out.push(m[2]);
    } else if (inside) out.push(line);
  }
  return out.join("\n");
}
