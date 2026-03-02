import { useState, useEffect } from "react";
import { Card, CardHeader, CardTitle, Badge, Button, Input, Spinner } from "../ui/index.ts";
import { Select } from "../ui/Input.tsx";
import { api } from "../../lib/api.ts";
import { useSSE } from "../../hooks/useSSE.ts";

interface GitHubRepo {
  name: string;
  fullName?: string;
  description: string | null;
  url: string;
  visibility: string;
  primaryLanguage?: { name: string } | null;
  language?: string;
  updatedAt: string;
}

interface GitHubAccount {
  login: string;
  label: string;
  role: string;
}

interface PRItem {
  number: number;
  title: string;
  state: string;
  author: { login: string };
  createdAt: string;
  updatedAt: string;
  labels: Array<{ name: string; color: string }>;
  headRefName: string;
  baseRefName: string;
  additions: number;
  deletions: number;
  comments: Array<any>;
}

interface IssueItem {
  number: number;
  title: string;
  state: string;
  author: { login: string };
  createdAt: string;
  updatedAt: string;
  labels: Array<{ name: string; color: string }>;
  comments: Array<any>;
}

interface Comment {
  id: number;
  body: string;
  user: string;
  createdAt: string;
  updatedAt: string;
}

interface Review {
  id: number;
  body: string;
  state: string;
  user: string;
  submittedAt: string;
}

interface DetailPR extends PRItem {
  body: string;
  mergeable: string;
  reviewDecision: string;
  commits: Array<any>;
  comments: Comment[];
  reviews: Review[];
}

interface DetailIssue extends IssueItem {
  body: string;
  assignees: Array<{ login: string }>;
  comments: Comment[];
}

interface Props {
  onClone: (url: string, name: string, description: string) => void;
}

type RepoView = "prs" | "issues";

export function GitHubTab({ onClone }: Props) {
  const [accounts, setAccounts] = useState<GitHubAccount[]>([]);
  const [selectedAccount, setSelectedAccount] = useState("");
  const [repos, setRepos] = useState<GitHubRepo[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<GitHubRepo[] | null>(null);
  const [searching, setSearching] = useState(false);

  // Repo detail view
  const [activeRepo, setActiveRepo] = useState<{ owner: string; name: string } | null>(null);
  const [repoView, setRepoView] = useState<RepoView>("prs");
  const [stateFilter, setStateFilter] = useState("open");

  // PR/Issue lists
  const [prs, setPrs] = useState<PRItem[]>([]);
  const [issues, setIssues] = useState<IssueItem[]>([]);
  const [loadingList, setLoadingList] = useState(false);

  // Detail view
  const [detailPR, setDetailPR] = useState<DetailPR | null>(null);
  const [detailIssue, setDetailIssue] = useState<DetailIssue | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  // Agent address state
  const [addressTaskId, setAddressTaskId] = useState<string | null>(null);
  const [addressing, setAddressing] = useState(false);
  const [agentOutput, setAgentOutput] = useState<string>("");
  const [addressError, setAddressError] = useState<string | null>(null);
  const [addressDone, setAddressDone] = useState(false);

  const { messages: agentMessages, connected: agentConnected } = useSSE(
    addressTaskId ? `/tasks/${addressTaskId}/stream` : null
  );

  // Extract agent output from SSE messages
  useEffect(() => {
    if (!agentMessages.length) return;
    const parts: string[] = [];
    for (const msg of agentMessages) {
      if (msg.type === "assistant" && msg.data?.content) {
        for (const block of msg.data.content) {
          if (block.type === "text") parts.push(block.text);
        }
      }
      if (msg.type === "result") {
        if (msg.data?.result) parts.push(msg.data.result);
        setAddressing(false);
        setAddressDone(true);
      }
      if (msg.type === "error") {
        setAddressing(false);
        setAddressError(msg.data?.error || "Agent failed");
      }
      if (msg.type === "cancelled") {
        setAddressing(false);
        setAddressError("Agent was cancelled");
      }
    }
    if (parts.length > 0) {
      setAgentOutput(parts.join(""));
    }
  }, [agentMessages]);

  const startAddress = async (type: "pr" | "issue", num: number) => {
    if (!activeRepo) return;
    setAddressing(true);
    setAgentOutput("");
    setAddressError(null);
    setAddressTaskId(null);
    setAddressDone(false);
    try {
      const res = await api<{ id: string }>("/github/address", {
        method: "POST",
        body: JSON.stringify({
          type,
          owner: activeRepo.owner,
          repo: activeRepo.name,
          number: num,
        }),
      });
      setAddressTaskId(res.id);
    } catch (err: any) {
      setAddressing(false);
      setAddressError(err.message);
    }
  };

  useEffect(() => {
    api<GitHubAccount[]>("/github/accounts").then((accs) => {
      setAccounts(accs);
      if (accs.length > 0) setSelectedAccount(accs[0].login);
    });
  }, []);

  useEffect(() => {
    if (!selectedAccount) return;
    setLoading(true);
    setSearchResults(null);
    setSearchQuery("");
    setActiveRepo(null);
    api<GitHubRepo[]>(`/github/repos?owner=${selectedAccount}`)
      .then(setRepos)
      .finally(() => setLoading(false));
  }, [selectedAccount]);

  const handleSearch = async () => {
    if (!searchQuery.trim()) {
      setSearchResults(null);
      return;
    }
    setSearching(true);
    try {
      const results = await api<GitHubRepo[]>(
        `/github/search?q=${encodeURIComponent(searchQuery)}`
      );
      setSearchResults(results);
    } finally {
      setSearching(false);
    }
  };

  const openRepo = (repo: GitHubRepo) => {
    const full = repo.fullName || `${selectedAccount}/${repo.name}`;
    const [owner, name] = full.includes("/") ? full.split("/") : [selectedAccount, repo.name];
    setActiveRepo({ owner, name });
    setRepoView("prs");
    setStateFilter("open");
    setDetailPR(null);
    setDetailIssue(null);
    loadPRs(owner, name, "open");
  };

  const loadPRs = async (owner: string, name: string, state: string) => {
    setLoadingList(true);
    try {
      const data = await api<PRItem[]>(`/github/repos/${owner}/${name}/prs?state=${state}`);
      setPrs(data);
    } catch {
      setPrs([]);
    } finally {
      setLoadingList(false);
    }
  };

  const loadIssues = async (owner: string, name: string, state: string) => {
    setLoadingList(true);
    try {
      const data = await api<IssueItem[]>(`/github/repos/${owner}/${name}/issues?state=${state}`);
      setIssues(data);
    } catch {
      setIssues([]);
    } finally {
      setLoadingList(false);
    }
  };

  const switchRepoView = (view: RepoView) => {
    if (!activeRepo) return;
    setRepoView(view);
    setDetailPR(null);
    setDetailIssue(null);
    if (view === "prs") loadPRs(activeRepo.owner, activeRepo.name, stateFilter);
    else loadIssues(activeRepo.owner, activeRepo.name, stateFilter);
  };

  const switchStateFilter = (state: string) => {
    if (!activeRepo) return;
    setStateFilter(state);
    setDetailPR(null);
    setDetailIssue(null);
    if (repoView === "prs") loadPRs(activeRepo.owner, activeRepo.name, state);
    else loadIssues(activeRepo.owner, activeRepo.name, state);
  };

  const openPR = async (num: number) => {
    if (!activeRepo) return;
    setLoadingDetail(true);
    setDetailPR(null);
    setDetailIssue(null);
    try {
      const data = await api<DetailPR>(`/github/repos/${activeRepo.owner}/${activeRepo.name}/prs/${num}`);
      setDetailPR(data);
    } finally {
      setLoadingDetail(false);
    }
  };

  const openIssue = async (num: number) => {
    if (!activeRepo) return;
    setLoadingDetail(true);
    setDetailPR(null);
    setDetailIssue(null);
    try {
      const data = await api<DetailIssue>(`/github/repos/${activeRepo.owner}/${activeRepo.name}/issues/${num}`);
      setDetailIssue(data);
    } finally {
      setLoadingDetail(false);
    }
  };

  const resetAgentState = () => {
    setAddressTaskId(null);
    setAddressing(false);
    setAgentOutput("");
    setAddressError(null);
    setAddressDone(false);
  };

  const backToList = () => {
    setDetailPR(null);
    setDetailIssue(null);
    resetAgentState();
  };

  const backToRepos = () => {
    setActiveRepo(null);
    setDetailPR(null);
    setDetailIssue(null);
    resetAgentState();
  };

  const displayRepos = searchResults ?? repos;
  const langName = (r: GitHubRepo) =>
    r.primaryLanguage?.name || r.language || null;

  const fmtDate = (iso: string) => {
    const d = new Date(iso);
    return d.toLocaleDateString() + " " + d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  };

  const relDate = (iso: string) => {
    const ms = Date.now() - new Date(iso).getTime();
    const mins = Math.floor(ms / 60000);
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    const days = Math.floor(hrs / 24);
    if (days < 30) return `${days}d ago`;
    return new Date(iso).toLocaleDateString();
  };

  const stateBadge = (state: string) => {
    const s = state.toUpperCase();
    if (s === "OPEN") return <Badge variant="success">open</Badge>;
    if (s === "CLOSED") return <Badge variant="danger">closed</Badge>;
    if (s === "MERGED") return <Badge variant="purple">merged</Badge>;
    return <Badge>{state}</Badge>;
  };

  const reviewBadge = (state: string) => {
    if (state === "APPROVED") return <Badge variant="success">approved</Badge>;
    if (state === "CHANGES_REQUESTED") return <Badge variant="warning">changes requested</Badge>;
    if (state === "COMMENTED") return <Badge variant="info">commented</Badge>;
    if (state === "DISMISSED") return <Badge variant="danger">dismissed</Badge>;
    return <Badge>{state}</Badge>;
  };

  // --- Detail views ---

  if (activeRepo && (detailPR || detailIssue || loadingDetail)) {
    return (
      <div className="space-y-4">
        <div className="flex items-center gap-2">
          <Button size="sm" variant="ghost" onClick={backToList}>
            {activeRepo.owner}/{activeRepo.name}
          </Button>
          <span className="text-fg-dark">/</span>
          <span className="text-sm text-fg-dim">
            {detailPR ? `PR #${detailPR.number}` : detailIssue ? `Issue #${detailIssue.number}` : "Loading..."}
          </span>
        </div>

        {loadingDetail && <Spinner />}

        {detailPR && (
          <div className="space-y-4">
            <Card>
              <CardHeader>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    {stateBadge(detailPR.state)}
                    {detailPR.reviewDecision && reviewBadge(detailPR.reviewDecision)}
                    {detailPR.labels?.map((l) => (
                      <Badge key={l.name} variant="info">{l.name}</Badge>
                    ))}
                  </div>
                  <CardTitle>#{detailPR.number} {detailPR.title}</CardTitle>
                  <p className="text-xs text-fg-dim mt-1">
                    {detailPR.author?.login} wants to merge <span className="font-mono text-cyan">{detailPR.headRefName}</span> into <span className="font-mono text-cyan">{detailPR.baseRefName}</span>
                  </p>
                  <div className="flex items-center gap-3 mt-2 text-xs text-fg-dark">
                    <span className="text-green">+{detailPR.additions}</span>
                    <span className="text-red">-{detailPR.deletions}</span>
                    <span>Created {relDate(detailPR.createdAt)}</span>
                    <span>Updated {relDate(detailPR.updatedAt)}</span>
                  </div>
                </div>
                <Button
                  size="sm"
                  onClick={() => startAddress("pr", detailPR.number)}
                  disabled={addressing}
                >
                  {addressing ? "Addressing..." : "Auto Address"}
                </Button>
              </CardHeader>
              {detailPR.body && (
                <pre className="text-sm text-fg bg-bg-dark rounded p-4 mt-3 whitespace-pre-wrap break-words max-h-64 overflow-y-auto">
                  {detailPR.body}
                </pre>
              )}
            </Card>

            {/* Reviews */}
            {detailPR.reviews?.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-medium text-fg-dim">Reviews ({detailPR.reviews.length})</h3>
                {detailPR.reviews.map((r) => (
                  <Card key={r.id} className="!py-3">
                    <div className="flex items-center gap-2 mb-2">
                      <span className="text-xs font-medium text-fg">{r.user}</span>
                      {reviewBadge(r.state)}
                      <span className="text-[10px] text-fg-dark ml-auto">{relDate(r.submittedAt)}</span>
                    </div>
                    {r.body && (
                      <pre className="text-xs text-fg-dim whitespace-pre-wrap break-words">{r.body}</pre>
                    )}
                  </Card>
                ))}
              </div>
            )}

            {/* Comments */}
            {detailPR.comments?.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-medium text-fg-dim">Comments ({detailPR.comments.length})</h3>
                {detailPR.comments.map((cm) => (
                  <Card key={cm.id} className="!py-3">
                    <div className="flex items-center gap-2 mb-2">
                      <span className="text-xs font-medium text-fg">{cm.user}</span>
                      <span className="text-[10px] text-fg-dark ml-auto">{relDate(cm.createdAt)}</span>
                    </div>
                    <pre className="text-xs text-fg-dim whitespace-pre-wrap break-words">{cm.body}</pre>
                  </Card>
                ))}
              </div>
            )}

            {detailPR.comments?.length === 0 && detailPR.reviews?.length === 0 && (
              <p className="text-sm text-fg-dim text-center py-4">No comments or reviews yet.</p>
            )}

            {/* Agent progress */}
            {(addressing || agentOutput || addressError) && (
              <Card>
                <CardHeader>
                  <div className="flex items-center gap-2">
                    <CardTitle>Agent</CardTitle>
                    {agentConnected && <Spinner size="sm" />}
                    {addressDone && <Badge variant="success">done</Badge>}
                    {addressError && <Badge variant="danger">error</Badge>}
                  </div>
                </CardHeader>
                {addressError && (
                  <p className="text-xs text-red mb-2">{addressError}</p>
                )}
                {agentOutput ? (
                  <pre className="text-xs text-fg bg-bg-dark rounded p-3 whitespace-pre-wrap break-words max-h-96 overflow-y-auto">
                    {agentOutput}
                  </pre>
                ) : addressing && !addressError ? (
                  <div className="flex items-center gap-2 py-4">
                    <Spinner size="sm" />
                    <span className="text-sm text-fg-dim">Agent is addressing PR #{detailPR.number}...</span>
                  </div>
                ) : null}
              </Card>
            )}
          </div>
        )}

        {detailIssue && (
          <div className="space-y-4">
            <Card>
              <CardHeader>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    {stateBadge(detailIssue.state)}
                    {detailIssue.labels?.map((l) => (
                      <Badge key={l.name} variant="info">{l.name}</Badge>
                    ))}
                  </div>
                  <CardTitle>#{detailIssue.number} {detailIssue.title}</CardTitle>
                  <div className="flex items-center gap-3 mt-2 text-xs text-fg-dark">
                    <span>{detailIssue.author?.login}</span>
                    {detailIssue.assignees?.length > 0 && (
                      <span>Assigned: {detailIssue.assignees.map((a) => a.login).join(", ")}</span>
                    )}
                    <span>Created {relDate(detailIssue.createdAt)}</span>
                    <span>Updated {relDate(detailIssue.updatedAt)}</span>
                  </div>
                </div>
                <Button
                  size="sm"
                  onClick={() => startAddress("issue", detailIssue.number)}
                  disabled={addressing}
                >
                  {addressing ? "Addressing..." : "Auto Address"}
                </Button>
              </CardHeader>
              {detailIssue.body && (
                <pre className="text-sm text-fg bg-bg-dark rounded p-4 mt-3 whitespace-pre-wrap break-words max-h-64 overflow-y-auto">
                  {detailIssue.body}
                </pre>
              )}
            </Card>

            {/* Comments */}
            {detailIssue.comments?.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-xs font-medium text-fg-dim">Comments ({detailIssue.comments.length})</h3>
                {detailIssue.comments.map((cm) => (
                  <Card key={cm.id} className="!py-3">
                    <div className="flex items-center gap-2 mb-2">
                      <span className="text-xs font-medium text-fg">{cm.user}</span>
                      <span className="text-[10px] text-fg-dark ml-auto">{relDate(cm.createdAt)}</span>
                    </div>
                    <pre className="text-xs text-fg-dim whitespace-pre-wrap break-words">{cm.body}</pre>
                  </Card>
                ))}
              </div>
            )}

            {detailIssue.comments?.length === 0 && (
              <p className="text-sm text-fg-dim text-center py-4">No comments yet.</p>
            )}

            {/* Agent progress */}
            {(addressing || agentOutput || addressError) && (
              <Card>
                <CardHeader>
                  <div className="flex items-center gap-2">
                    <CardTitle>Agent</CardTitle>
                    {agentConnected && <Spinner size="sm" />}
                    {addressDone && <Badge variant="success">done</Badge>}
                    {addressError && <Badge variant="danger">error</Badge>}
                  </div>
                </CardHeader>
                {addressError && (
                  <p className="text-xs text-red mb-2">{addressError}</p>
                )}
                {agentOutput ? (
                  <pre className="text-xs text-fg bg-bg-dark rounded p-3 whitespace-pre-wrap break-words max-h-96 overflow-y-auto">
                    {agentOutput}
                  </pre>
                ) : addressing && !addressError ? (
                  <div className="flex items-center gap-2 py-4">
                    <Spinner size="sm" />
                    <span className="text-sm text-fg-dim">Agent is addressing Issue #{detailIssue.number}...</span>
                  </div>
                ) : null}
              </Card>
            )}
          </div>
        )}
      </div>
    );
  }

  // --- Repo detail (PR/Issue list) ---

  if (activeRepo) {
    return (
      <div className="space-y-4">
        {/* Breadcrumb + controls */}
        <div className="flex items-center gap-3">
          <Button size="sm" variant="ghost" onClick={backToRepos}>
            Repos
          </Button>
          <span className="text-fg-dark">/</span>
          <span className="text-sm font-medium text-fg">{activeRepo.owner}/{activeRepo.name}</span>

          <div className="flex-1" />

          <div className="flex items-center gap-1">
            <button
              onClick={() => switchRepoView("prs")}
              className={`px-3 py-1 text-xs rounded-md cursor-pointer transition-colors ${
                repoView === "prs" ? "bg-magenta/15 text-magenta" : "text-fg-dim hover:text-fg"
              }`}
            >
              Pull Requests
            </button>
            <button
              onClick={() => switchRepoView("issues")}
              className={`px-3 py-1 text-xs rounded-md cursor-pointer transition-colors ${
                repoView === "issues" ? "bg-magenta/15 text-magenta" : "text-fg-dim hover:text-fg"
              }`}
            >
              Issues
            </button>
          </div>

          <Select
            value={stateFilter}
            onChange={(e: any) => switchStateFilter(e.target.value)}
            className="text-xs w-28"
          >
            <option value="open">Open</option>
            <option value="closed">Closed</option>
            <option value="all">All</option>
          </Select>
        </div>

        {loadingList && <Spinner />}

        {/* PR list */}
        {!loadingList && repoView === "prs" && (
          prs.length === 0 ? (
            <p className="text-sm text-fg-dim text-center py-8">No pull requests found.</p>
          ) : (
            <div className="space-y-2">
              {prs.map((pr) => (
                <Card
                  key={pr.number}
                  className="!py-3 cursor-pointer hover:border-blue/40 transition-colors"
                  onClick={() => openPR(pr.number)}
                >
                  <div className="flex items-center gap-2">
                    {stateBadge(pr.state)}
                    <span className="text-xs text-fg-dark">#{pr.number}</span>
                    <span className="text-sm font-medium text-fg truncate flex-1">{pr.title}</span>
                    {pr.labels?.map((l) => (
                      <Badge key={l.name} variant="info">{l.name}</Badge>
                    ))}
                    {(pr.comments as any)?.length > 0 && (
                      <span className="text-[10px] text-fg-dark">{(pr.comments as any).length} comments</span>
                    )}
                  </div>
                  <div className="flex items-center gap-3 mt-1.5 text-[10px] text-fg-dark">
                    <span>{pr.author?.login}</span>
                    <span className="font-mono text-cyan">{pr.headRefName}</span>
                    <span className="text-green">+{pr.additions}</span>
                    <span className="text-red">-{pr.deletions}</span>
                    <span className="ml-auto">{relDate(pr.updatedAt)}</span>
                  </div>
                </Card>
              ))}
            </div>
          )
        )}

        {/* Issue list */}
        {!loadingList && repoView === "issues" && (
          issues.length === 0 ? (
            <p className="text-sm text-fg-dim text-center py-8">No issues found.</p>
          ) : (
            <div className="space-y-2">
              {issues.map((issue) => (
                <Card
                  key={issue.number}
                  className="!py-3 cursor-pointer hover:border-blue/40 transition-colors"
                  onClick={() => openIssue(issue.number)}
                >
                  <div className="flex items-center gap-2">
                    {stateBadge(issue.state)}
                    <span className="text-xs text-fg-dark">#{issue.number}</span>
                    <span className="text-sm font-medium text-fg truncate flex-1">{issue.title}</span>
                    {issue.labels?.map((l) => (
                      <Badge key={l.name} variant="info">{l.name}</Badge>
                    ))}
                    {(issue.comments as any)?.length > 0 && (
                      <span className="text-[10px] text-fg-dark">{(issue.comments as any).length} comments</span>
                    )}
                  </div>
                  <div className="flex items-center gap-3 mt-1.5 text-[10px] text-fg-dark">
                    <span>{issue.author?.login}</span>
                    <span className="ml-auto">{relDate(issue.updatedAt)}</span>
                  </div>
                </Card>
              ))}
            </div>
          )
        )}
      </div>
    );
  }

  // --- Repo list ---

  return (
    <div className="space-y-4">
      {/* Controls */}
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-2">
          {accounts.map((acc) => (
            <button
              key={acc.login}
              onClick={() => setSelectedAccount(acc.login)}
              className={`px-3 py-1.5 text-xs rounded-md border transition-colors cursor-pointer ${
                selectedAccount === acc.login
                  ? "bg-magenta/15 border-magenta text-magenta"
                  : "bg-bg-dark border-border text-fg-dim hover:text-fg hover:border-fg-dark"
              }`}
            >
              {acc.label}
            </button>
          ))}
        </div>

        <div className="flex-1" />

        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            handleSearch();
          }}
        >
          <Input
            placeholder="Search repos..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-56 !py-1.5"
          />
          <Button size="sm" variant="secondary" onClick={handleSearch}>
            Search
          </Button>
          {searchResults && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setSearchResults(null);
                setSearchQuery("");
              }}
            >
              Clear
            </Button>
          )}
        </form>
      </div>

      {/* Results */}
      {loading || searching ? (
        <Spinner />
      ) : displayRepos.length === 0 ? (
        <p className="text-sm text-fg-dim">No repos found.</p>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          {displayRepos.map((repo) => (
            <Card key={repo.url} className="!py-3 group">
              <CardHeader>
                <div
                  className="min-w-0 flex-1 cursor-pointer"
                  onClick={() => openRepo(repo)}
                >
                  <CardTitle className="truncate hover:text-blue transition-colors">
                    {repo.fullName || repo.name}
                  </CardTitle>
                  {repo.description && (
                    <p className="text-xs text-fg-dim mt-0.5 line-clamp-2">
                      {repo.description}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => openRepo(repo)}
                  >
                    Browse
                  </Button>
                  <Button
                    size="sm"
                    onClick={() =>
                      onClone(
                        repo.url,
                        repo.name,
                        repo.description || ""
                      )
                    }
                  >
                    Clone
                  </Button>
                </div>
              </CardHeader>
              <div className="flex items-center gap-2 mt-2">
                {langName(repo) && (
                  <Badge variant="info">{langName(repo)}</Badge>
                )}
                <Badge
                  variant={repo.visibility === "PUBLIC" || repo.visibility === "public" ? "success" : "warning"}
                >
                  {repo.visibility.toLowerCase()}
                </Badge>
                <span className="text-xs text-fg-dark ml-auto">
                  {new Date(repo.updatedAt).toLocaleDateString()}
                </span>
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
