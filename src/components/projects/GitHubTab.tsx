import { useState, useEffect } from "react";
import { Card, CardHeader, CardTitle, Badge, Button, Input, Spinner } from "../ui/index.ts";
import { api } from "../../lib/api.ts";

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

interface Props {
  onClone: (url: string, name: string, description: string) => void;
}

export function GitHubTab({ onClone }: Props) {
  const [accounts, setAccounts] = useState<GitHubAccount[]>([]);
  const [selectedAccount, setSelectedAccount] = useState("");
  const [repos, setRepos] = useState<GitHubRepo[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<GitHubRepo[] | null>(null);
  const [searching, setSearching] = useState(false);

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

  const displayRepos = searchResults ?? repos;
  const langName = (r: GitHubRepo) =>
    r.primaryLanguage?.name || r.language || null;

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
            <Card key={repo.url} className="!py-3">
              <CardHeader>
                <div className="min-w-0 flex-1">
                  <CardTitle className="truncate">
                    {repo.fullName || repo.name}
                  </CardTitle>
                  {repo.description && (
                    <p className="text-xs text-fg-dim mt-0.5 line-clamp-2">
                      {repo.description}
                    </p>
                  )}
                </div>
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
