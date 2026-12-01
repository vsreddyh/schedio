import React, { useState, useEffect, useCallback, useRef } from "react";
import axios from "axios";
import {
  Search,
  Compass,
  Bookmark,
  BookmarkCheck,
  ArrowLeft,
  ArrowRight,
  LogOut,
  Sparkles,
  TrendingUp,
  Building2,
  AlertTriangle,
} from "lucide-react";
import { useParams, useNavigate } from "react-router-dom";
import { AppShell } from "./app-shell";
import Filters from "./filters";
import StudentData from "./StudentData";
import ProjectPortfolio from "./ProjectPortfolio";
import HomePage from "./HomePage";
import NothingHere from "./nothinghere";
import ProjectCard from "./ProjectCard";
import { Card, CardContent } from "./ui/card";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./ui/select";
import { Badge } from "./ui/badge";
import { Avatar, AvatarImage, AvatarFallback } from "./ui/avatar";
import { Tabs, TabsList, TabsTrigger } from "./ui/tabs";
import { PageHeader } from "./brand";
import { BACKEND_URL } from "../lib/backend";
import { Spinner } from "./ui/spinner";
import { cn } from "../lib/utils";

const POPULAR_SEARCHES = [
  "Web development",
  "Artificial Intelligence",
  "Healthcare",
  "Cyber Security",
];

function HRMAIN({ checkSession }) {
  const navigate = useNavigate();
  const expiredRef = useRef(false);
  const [display, setDisplay] = useState(0);
  const [students, setStudents] = useState([]);
  const [receivedData, setReceivedData] = useState({ category: "Any", college_name: "Any", sort_by: "Upload Date", order: false });
  const [isProfileVisible, setIsProfileVisible] = useState(false);
  const [projects, setProjects] = useState([]);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);
  const [sendDataToStudent, setSendDataToStudent] = useState(null);
  const [hrdetails, setHrdetails] = useState([]);
  const [isSiderVisible, setIsSiderVisible] = useState(false);
  const [, setBodyGridColumn] = useState("span 2");
  const [stack, setstack] = useState([[0]]);
  const [query, setQuery] = useState("");
  const [searchType, setSearchType] = useState("Project Search");
  const [savedIds, setSavedIds] = useState([]);

  const toggleDashboard1 = () => setIsProfileVisible((p) => !p);

  const toggleBookmark = (e, id) => {
    e.stopPropagation();
    setSavedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const FilterData = useCallback((data) => {
    updateReceivedData(data);
    setCurrentPage(1);
  }, []);

  const handleDomainClick = async (data) => {
    setSearchError(null);
    try {
      const result = await runGuardedSearch((signal) =>
        axios.get(`${BACKEND_URL}/en/getdomainbyclick?term=${encodeURIComponent(data)}`, { signal, timeout: HR_SEARCH_TIMEOUT_MS })
      );
      if (result === null) {
        return;
      }
      setProjects(result);
      goDisplay(6);
      setstack((prev) => [...prev, [6, data]]);
    } catch (error) {
      console.error("Error fetching data:", error);
      setSearchError({
        message: isSearchTimeout(error)
          ? "Domain search timed out. The server is taking too long — try again."
          : "Domain search failed. Check your connection and try again.",
        retry: () => handleDomainClick(data),
      });
    }
  };

  // In-flight search request: starting a new search aborts the previous one
  // so a slower earlier response can never overwrite the current query's
  // results (out-of-order resolution). `searching` drives the header spinner.
  // axios has no default timeout, so every search round-trip carries an
  // explicit bound: a wedged backend would otherwise leave the Searching…
  // spinner stuck forever (#185).
  const HR_SEARCH_TIMEOUT_MS = 20000;
  const isSearchTimeout = (error) =>
    !!error &&
    (error.code === "ECONNABORTED" ||
      /timeout of \d+ms exceeded/i.test(error.message || ""));
  // Last search failure to surface: the results views only know how to render
  // lists/empty states, so without this a failed request leaves the previous
  // view (or skeletons) with no explanation and no retry.
  // Shape { message, retry }: retry replays the specific failed action, so
  // "Try again" always matches the banner text (a catalog failure must not
  // re-run an old search query, and vice versa).
  const [searchError, setSearchError] = useState(null);
  // Last submitted search, so "Try again" re-runs the failed query/type
  // instead of whatever the controls happen to hold now (the user may have
  // switched the search type after the failure).
  const lastSearchRef = useRef(null);
  const retrySearch = () => {
    const last = lastSearchRef.current;
    if (!last || !String(last.query || "").trim()) {
      setSearchError(null);
      return;
    }
    setQuery(last.query);
    setSearchType(last.kind === "student" ? "Student Search" : "Project Search");
    if (last.kind === "student") handlestusearch(last.query);
    else handlesearch(last.query);
  };
  const searchAbortRef = useRef(null);
  const [searching, setSearching] = useState(false);
  const runGuardedSearch = async (request) => {
    if (searchAbortRef.current) {
      searchAbortRef.current.abort();
    }
    const controller = new AbortController();
    searchAbortRef.current = controller;
    setSearching(true);
    try {
      const response = await request(controller.signal);
      // Superseded (a newer search started while this one was in flight).
      if (searchAbortRef.current !== controller) {
        return null;
      }
      return response.data;
    } catch (error) {
      if (error && (error.code === "ERR_CANCELED" || error.name === "CanceledError")) {
        return null;
      }
      throw error;
    } finally {
      if (searchAbortRef.current === controller) {
        searchAbortRef.current = null;
        setSearching(false);
      }
    }
  };
  useEffect(() => () => {
    cancelSearch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Cancels any in-flight guarded request and retires its generation: a
  // response that already resolved (so abort() cannot stop it) still fails
  // the ref-identity check in runGuardedSearch and is ignored instead of
  // overwriting the view we are navigating to. Also drops any search error
  // banner: it belongs to the view being left, and "Try again" must never
  // re-run a stale query over unrelated content.
  const cancelSearch = () => {
    searchAbortRef.current?.abort();
    searchAbortRef.current = null;
    setSearching(false);
    setSearchError(null);
  };

  // Every view transition goes through here so a stale in-flight request can
  // never land after the view changed (cancelling is idempotent when nothing
  // is in flight).
  const goDisplay = (value) => {
    cancelSearch();
    setDisplay(value);
  };

  const handlestusearch = async (data) => {
    setSearchError(null);
    lastSearchRef.current = { kind: "student", query: data };
    try {
      const queryString = `?type=${encodeURIComponent("Student Search")}&search=${encodeURIComponent(data)}`;
      const result = await runGuardedSearch((signal) =>
        axios.get(`${BACKEND_URL}/en/hrmainsearch${queryString}`, { signal, timeout: HR_SEARCH_TIMEOUT_MS })
      );
      if (result === null) {
        return;
      }
      // Own display value (7): sharing 3 with bookmarks highlighted student
      // search results as "Bookmarks".
      goDisplay(7);
      setstack((prev) => [...prev, [7, data]]);
      setStudents(result);
    } catch (error) {
      console.error("Error fetching data:", error);
      setSearchError({
        message: isSearchTimeout(error)
          ? "Student search timed out. The server is taking too long — try again."
          : "Student search failed. Check your connection and try again.",
        retry: retrySearch,
      });
    }
  };

  const updateReceivedData = (data) => setReceivedData((prev) => ({ ...prev, ...data }));

  const { projid } = useParams();

  const openproject = async (data) => {
    goDisplay(1);
    setSendDataToStudent(data);
    setstack((prev) => [...prev, [1, data]]);
  };

  // Catalog fetch shared by the mount effect and header/inner Explore nav.
  // Kept separate from fetchData so header navigation never hits the
  // deep-link branch below (which would re-open the detail view).
  const fetchCatalog = async () => {
    setSearchError(null);
    try {
      const queryParams = new URLSearchParams({ ...receivedData, page: currentPage });
      const data = await runGuardedSearch((signal) =>
        axios.get(`${BACKEND_URL}/en/projects?${queryParams}`, { signal, timeout: HR_SEARCH_TIMEOUT_MS })
      );
      if (data === null) {
        return;
      }
      setProjects(data.list);
      setTotalPages(data.total_pages);
      goDisplay(data.display);
      setstack((prev) => [...prev, [2, queryParams]]);
    } catch (error) {
      console.error("Error fetching data:", error);
      setSearchError({
        message: isSearchTimeout(error)
          ? "Explore catalog timed out. The server is taking too long — try again."
          : "Explore catalog failed to load. Check your connection and try again.",
        retry: () => fetchCatalog(),
      });
    }
  };

  // Which list a student detail was opened from (bookmarks vs student
  // search), so the header keeps the right highlight on display 4.
  // Defaults to explore (e.g. deep links, project-team opens).
  const [detailSource, setDetailSource] = useState("explore");
  const openstuinfo = async (data) => {
    const from = stack.length ? stack[stack.length - 1][0] : null;
    setDetailSource(from === 3 ? "bookmarks" : "explore");
    goDisplay(4);
    setSendDataToStudent(data);
    setstack((prev) => [...prev, [4, data]]);
  };

  // Transient deep-link validation failure (network/5xx). Unlike an invalid
  // id, this is *unknown* — not "not found" — so the URL is kept for retry
  // and an error banner with retry is shown instead of silently landing on
  // the catalog.
  const [linkError, setLinkError] = useState(false);
  const fetchData = async () => {
    try {
      if (projid) {
        setLinkError(false);
        const response = await axios.get(`${BACKEND_URL}/en/validateurl?projid=${projid}`);
        if (response.data === 1) { openproject(projid); setLinkError(false); }
        else if (response.data === 2) { openstuinfo(projid); setLinkError(false); }
        else {
          // Invalid id: drop the dead URL and land on the dashboard like a
          // fresh load, instead of leaving a stale address over detail state.
          navigate("/hrmain", { replace: true });
          setSendDataToStudent(null);
          setstack([[0]]);
          goDisplay(0);
          setLinkError(false);
        }
      } else {
        await fetchCatalog();
      }
    } catch (error) {
      console.error("Error fetching data:", error);
      if (projid) {
        setLinkError(true);
      }
    }
  };

  const handlesearch = async (inputData) => {
    setSearchError(null);
    lastSearchRef.current = { kind: "project", query: inputData };
    try {
      const result = await runGuardedSearch((signal) =>
        axios.get(`${BACKEND_URL}/en/getsearchbyclick?term=${encodeURIComponent(inputData)}`, { signal, timeout: HR_SEARCH_TIMEOUT_MS })
      );
      if (result === null) {
        return;
      }
      goDisplay(6);
      setstack((prev) => [...prev, [6, inputData]]);
      setProjects(result);
    } catch (error) {
      console.error("Error fetching suggestions:", error);
      setSearchError({
        message: isSearchTimeout(error)
          ? "Project search timed out. The server is taking too long — try again."
          : "Project search failed. Check your connection and try again.",
        retry: retrySearch,
      });
    }
  };

  const handleOptionClick = () => fetchData();
  const handleNextPage = () => { if (currentPage < totalPages) setCurrentPage((p) => p + 1); };
  const handlePreviousPage = () => { if (currentPage > 1) setCurrentPage((p) => p - 1); };

  const killpage = () => {
    // Closing detail always lands on the Explore catalog with a clean URL:
    // replace (not push through "/") so Back cannot resurrect the detail.
    if (projid) {
      navigate("/hrmain", { replace: true });
    }
    goDisplay(2);
    setSendDataToStudent(null);
  };

  const ShowBookmarks = async () => {
    setSearchError(null);
    try {
      const data = await runGuardedSearch((signal) =>
        axios.get(`${BACKEND_URL}/en/getbookmarks`, { signal, timeout: HR_SEARCH_TIMEOUT_MS })
      );
      if (data === null) {
        return;
      }
      goDisplay(3);
      setstack((prev) => [...prev, [3, 1, "bookmark"]]);
      setStudents(data);
    } catch (error) {
      console.error("Error fetching bookmarks:", error);
      setSearchError({
        message: isSearchTimeout(error)
          ? "Bookmarks timed out. The server is taking too long — try again."
          : "Bookmarks failed to load. Check your connection and try again.",
        retry: () => ShowBookmarks(),
      });
    }
  };

  // Tracks whether the profile fetch has settled: until then the header
  // account slot shows a neutral skeleton instead of logged-out CTAs.
  // Set only on success (see CollegeMain for why failures keep loading).
  const [profileLoaded, setProfileLoaded] = useState(false);
  const handlehrdetail = async () => {
    try {
      const response = await axios.get(`${BACKEND_URL}/en/gethrdetails`);
      setHrdetails(response.data);
      setProfileLoaded(true);
    } catch (error) {
      console.error("error occurred:", error);
    }
  };

  useEffect(() => {
    // Load the recruiter profile on mount so the shared header knows the
    // session is authenticated instead of falling back to signed-out CTAs.
    handlehrdetail();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const deletesession = async () => {
    try {
      await axios.post(`${BACKEND_URL}/en/deletesession`);
      await checkSession();
    } catch (error) {
      console.error("Error deleting session:", error);
    }
  };

  useEffect(() => {
    if (display === 2) fetchData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [receivedData, currentPage]);

  useEffect(() => {
    if (projid) {
      fetchData();
    } else if (display === 1 || display === 4) {
      // Navigated off a deep link outside killpage (e.g. browser Back):
      // clear the stale detail view instead of showing it under a clean URL.
      // (killpage sets a non-detail view itself, so this never fires for it.)
      goDashboard();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projid]);

  useEffect(() => {
    const intervalId = setInterval(async () => {
      try {
        const response = await axios.get(`${BACKEND_URL}/checksessionexpiry`);
        if (response.data === 0 && !expiredRef.current) {
          expiredRef.current = true;
          try {
            clearInterval(intervalId);
            await checkSession();
            navigate("/", { replace: true, state: { sessionExpired: true } });
          } catch (error) {}
        }
      } catch (error) {
        console.error("Error checking session expiry:", error);
      }
    }, 10000);
    return () => clearInterval(intervalId);
  }, [checkSession, navigate]);

  const toggleDashboard = () => {
    setIsSiderVisible((p) => !p);
    setBodyGridColumn((p) => (p === "span 1" ? "span 2" : "span 1"));
  };
  const stackclear = () => { goDisplay(0); setstack([[0]]); };
  const stackexplore = () => fetchData();

  const submitSearch = () => {
    if (!query.trim()) return;
    if (searchType === "Project Search") handlesearch(query);
    else handlestusearch(query);
  };

  const runPopularSearch = (term) => {
    setQuery(term);
    handlesearch(term);
  };

  const nav = [
    { key: "explore", label: "Explore", icon: <Compass className="h-4 w-4" />, to: "/hrmain" },
    { key: "bookmarks", label: "Bookmarks", icon: <Bookmark className="h-4 w-4" />, to: "/hrmain" },
  ];
  const activeKey = display === 3 ? "bookmarks" : display === 4 ? detailSource : "explore";

  // Header nav mirrors the in-content tab bar: Explore refreshes the catalog,
  // Bookmarks loads the shortlist. Student search results have their own
  // display value (7, highlighted as Explore); a deep-link URL
  // (/hrmain/:projid) is cleared first so refresh cannot reopen the detail
  // view, and the catalog path bypasses fetchData's deep-link branch for the
  // same reason. (The Students item was removed — the students view only
  // exists as a detail page needing a student id, so a header button for it
  // would be decorative again.)
  // Full reset to the dashboard view (used after dead links and from the
  // error banner): replaces a stale deep-link URL, clears selection and
  // back-stack, and clears any link error.
  const goDashboard = () => {
    if (projid) {
      navigate("/hrmain", { replace: true });
    }
    cancelSearch();
    setSendDataToStudent(null);
    setstack([[0]]);
    setLinkError(false);
    goDisplay(0);
  };

  const handleNavKey = (key) => {
    if (projid) {
      navigate("/hrmain", { replace: true });
    }
    // A pending request must not land after the navigation (cancel, not just
    // abort: an already-resolved response must also fail the generation check).
    cancelSearch();
    setLinkError(false);
    if (key === "bookmarks") {
      ShowBookmarks();
    } else {
      fetchCatalog();
    }
  };

  const headerSearch = (
    <div className="flex w-full min-w-0 items-center gap-2">
      <Select value={searchType} onValueChange={(value) => { setSearchType(value); if (searchError) setSearchError(null); }}>
        <SelectTrigger className="flex w-[110px] shrink-0 rounded-full bg-muted/60 sm:w-[150px]">
          <SelectValue placeholder="Search type" />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="Project Search">Projects</SelectItem>
          <SelectItem value="Student Search">Students</SelectItem>
        </SelectContent>
      </Select>
      <div className="relative min-w-0 flex-1">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          placeholder="Search for projects or students"
          value={query}
          onChange={(event) => { setQuery(event.target.value); if (searchError) setSearchError(null); }}
          onKeyDown={(event) => {
            if (event.key === "Enter") submitSearch();
          }}
          className="rounded-full bg-muted/60 pl-9"
        />
      </div>
      <Button variant="secondary" size="sm" onClick={submitSearch} aria-busy={searching} aria-label={searching ? "Searching…" : "Search"} title={searching ? "Searching…" : "Search"} className="shrink-0 rounded-full">
        {searching ? <Spinner className="h-4 w-4" /> : <Search className="h-4 w-4" />}
        <span className="hidden sm:inline">{searching ? "Searching…" : "Search"}</span>
      </Button>
    </div>
  );

  const renderStudentGrid = (list) => (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {list.map((student, index) => {
        const saved = savedIds.includes(student._id);
        return (
          <Card key={index} className="card-lift group min-w-0 cursor-pointer" onClick={() => openstuinfo(student._id)}>
            <CardContent className="flex gap-3 pt-6">
              <Avatar className="h-14 w-14 shrink-0 ring-1 ring-border">
                <AvatarImage src={`${BACKEND_URL}/en/image/${student.photo}`} alt="" />
                <AvatarFallback className="bg-brand-gradient text-sm font-bold text-white">
                  {(student.student_name || "ST").slice(0, 2).toUpperCase()}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0 flex-1">
                <h2 className="font-display truncate font-semibold">{student.student_name}</h2>
                <p className="truncate text-xs text-muted-foreground">{student.email_address}</p>
                <p className="truncate text-xs text-muted-foreground">{student.college_name}</p>
                <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                  Skills: {student.skills ? student.skills.toString() : "None"}
                </p>
                <div className="mt-2 flex items-center gap-2">
                  <Badge variant="secondary">Projects: {student.projects?.length || 0}</Badge>
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={(e) => toggleBookmark(e, student._id)}
                    aria-label={saved ? "Remove bookmark" : "Bookmark student"}
                    aria-pressed={saved}
                    className={cn("ml-auto h-8 w-8 rounded-full", saved && "text-primary")}
                  >
                    {saved ? <BookmarkCheck className="h-4 w-4" /> : <Bookmark className="h-4 w-4" />}
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );

  const renderProjectGrid = (list) => (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {list.map((s) => {
        const saved = savedIds.includes(s._id);
        return (
          <div key={s._id} className="card-lift relative min-w-0 rounded-xl">
            <div
              role="button"
              tabIndex={0}
              onClick={() => openproject(s._id)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  openproject(s._id);
                }
              }}
              className="block w-full cursor-pointer text-left outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-xl"
            >
              <ProjectCard projinfo={s} />
            </div>
            <Button
              variant="secondary"
              size="icon"
              onClick={(e) => toggleBookmark(e, s._id)}
              aria-label={saved ? "Remove bookmark" : "Bookmark project"}
              aria-pressed={saved}
              className="absolute right-3 top-3 h-8 w-8 rounded-full shadow-md"
            >
              {saved ? <BookmarkCheck className="h-4 w-4 text-primary" /> : <Bookmark className="h-4 w-4" />}
            </Button>
          </div>
        );
      })}
    </div>
  );

  const inSearchView = display === 0 || display === 2 || display === 6 || display === 3 || display === 7;

  return (
    <div className="min-h-screen bg-muted/30">
      <AppShell
        user={hrdetails?.hr_name ? { name: hrdetails.hr_name, email: hrdetails.email_address } : null}
        onLogout={deletesession}
        nav={nav}
        active={activeKey}
        search={headerSearch}
        userLoading={!profileLoaded}
        onNavigate={handleNavKey}
        onProfile={() => {
          toggleDashboard1();
          handlehrdetail();
        }}
        wide
      >
        {linkError && projid && (
          <div className="mb-4 flex flex-col gap-3 rounded-xl border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm sm:flex-row sm:items-center" role="alert">
            <p className="flex min-w-0 flex-1 items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-destructive" />
              <span>Couldn&apos;t open this link. Check your connection and try again.</span>
            </p>
            <div className="flex shrink-0 gap-2">
              <Button size="sm" onClick={() => { setLinkError(false); fetchData(); }} className="rounded-full">
                Try again
              </Button>
              <Button variant="outline" size="sm" onClick={goDashboard} className="rounded-full">
                Go to dashboard
              </Button>
            </div>
          </div>
        )}
        {isProfileVisible && hrdetails?.hr_name && (
          <div className="mb-4 flex flex-col gap-3 rounded-xl border bg-card px-4 py-3 shadow-sm sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <span className="bg-brand-gradient grid h-10 w-10 place-items-center rounded-xl text-white shadow-lg shadow-indigo-600/25">
                <Building2 className="h-5 w-5" />
              </span>
              <div>
                <p className="font-display font-semibold">{hrdetails.hr_name}</p>
                <p className="text-sm text-muted-foreground">{hrdetails.email_address}</p>
                <p className="text-sm text-muted-foreground">{hrdetails.company_name}</p>
              </div>
            </div>
            <button onClick={deletesession} className="inline-flex items-center gap-1.5 self-start text-sm font-medium text-destructive hover:underline sm:self-auto">
              <LogOut className="h-4 w-4" /> Log out
            </button>
          </div>
        )}

        {inSearchView && (
          <Card className="bg-brand-gradient mb-4 overflow-hidden border-0 text-white shadow-xl shadow-indigo-600/20">
            <CardContent className="relative px-5 py-6 sm:px-7">
              <div
                className="pointer-events-none absolute inset-0 opacity-30"
                style={{
                  backgroundImage:
                    "radial-gradient(480px 200px at 85% 0%, rgba(255,255,255,0.35), transparent), radial-gradient(360px 200px at 5% 100%, rgba(255,255,255,0.18), transparent)",
                }}
              />
              <div className="relative">
                <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.16em] text-white/70">
                  <Sparkles className="h-3.5 w-3.5" /> Talent search
                </p>
                <h1 className="font-display text-2xl font-bold tracking-tight sm:text-3xl">
                  Find your next <span className="underline decoration-white/40 underline-offset-4">hire</span>
                </h1>
                <p className="mt-1 max-w-xl text-sm text-white/80">
                  Search verified student projects and profiles across colleges.
                </p>
                <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                  <Select value={searchType} onValueChange={(value) => { setSearchType(value); if (searchError) setSearchError(null); }}>
                    <SelectTrigger className="border-white/25 bg-white/15 text-white hover:bg-white/20 sm:w-[190px] [&>span]:text-white [&_svg]:text-white/70">
                      <SelectValue placeholder="Search type" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Project Search">Project Search</SelectItem>
                      <SelectItem value="Student Search">Student Search</SelectItem>
                    </SelectContent>
                  </Select>
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-indigo-200" />
                    <Input
                      placeholder={searchType === "Project Search" ? "Search for projects, skills, domains..." : "Search for students, colleges, skills..."}
                      value={query}
                      onChange={(e) => { setQuery(e.target.value); if (searchError) setSearchError(null); }}
                      onKeyDown={(e) => { if (e.key === "Enter") submitSearch(); }}
                      className="border-white/25 bg-white/15 pl-9 text-white placeholder:text-indigo-100/70 focus-visible:ring-white/50"
                    />
                  </div>
                  <Button onClick={submitSearch} aria-busy={searching} className="rounded-full bg-white text-indigo-700 shadow-lg hover:bg-white/90">
                    {searching ? <Spinner className="h-4 w-4" /> : <Search className="h-4 w-4" />} {searching ? "Searching…" : "Search"}
                  </Button>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
                  <span className="inline-flex items-center gap-1 text-white/70">
                    <TrendingUp className="h-3.5 w-3.5" /> Popular:
                  </span>
                  {POPULAR_SEARCHES.map((term) => (
                    <button
                      key={term}
                      onClick={() => runPopularSearch(term)}
                      className="rounded-full border border-white/25 bg-white/10 px-3 py-1 text-xs font-medium text-white transition-colors hover:bg-white/25"
                    >
                      {term}
                    </button>
                  ))}
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {searchError && inSearchView && (
          <div className="mb-4 flex flex-col gap-3 rounded-xl border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm sm:flex-row sm:items-center" role="alert">
            <p className="flex min-w-0 flex-1 items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-destructive" />
              <span>{searchError.message}</span>
            </p>
            <div className="flex shrink-0 gap-2">
              <Button size="sm" onClick={() => searchError.retry && searchError.retry()} className="rounded-full">
                Try again
              </Button>
              <Button variant="outline" size="sm" onClick={() => setSearchError(null)} className="rounded-full">
                Dismiss
              </Button>
            </div>
          </div>
        )}

        {inSearchView && (
          <div className="mb-4">
            <Tabs value={display === 3 ? "bookmarks" : display === 0 ? "home" : "explore"} className="w-full">
              <TabsList className="rounded-full">
                <TabsTrigger value="home" onClick={stackclear} className="rounded-full">Home</TabsTrigger>
                <TabsTrigger value="explore" onClick={stackexplore} className="rounded-full">Explore</TabsTrigger>
                <TabsTrigger value="bookmarks" onClick={ShowBookmarks} className="rounded-full">
                  <Bookmark className="mr-1 h-3.5 w-3.5" /> Bookmarks
                </TabsTrigger>
              </TabsList>
            </Tabs>
          </div>
        )}

        {display === 0 ? (
          <HomePage handleOptionClick={handleOptionClick} handleDomainClick={handleDomainClick} handleclick={openproject} />
        ) : display === 1 ? (
          <ProjectPortfolio studata={sendDataToStudent} dis={killpage} openstuinfo={openstuinfo} />
        ) : display === 6 ? (
          <div className="space-y-4">
            <PageHeader
              eyebrow="Results"
              title="Search results"
              description={projects.length ? `${projects.length} project(s) found` : "Search projects by keyword"}
              actions={<Button variant="outline" size="sm" onClick={() => goDisplay(0)} className="rounded-full"><ArrowLeft className="h-4 w-4" /> Go back</Button>}
            />
            {projects.length === 0 ? <NothingHere title="No matches" description="Try a different keyword or popular search above." /> : renderProjectGrid(projects)}
          </div>
        ) : display === 3 || display === 7 ? (
          <div className="space-y-4">
            <PageHeader
              eyebrow="Shortlist"
              title="Students"
              description={`${students.length} profile(s)`}
              actions={<Button variant="outline" size="sm" onClick={() => goDisplay(0)} className="rounded-full"><ArrowLeft className="h-4 w-4" /> Go back</Button>}
            />
            {students.length === 0 ? <NothingHere title="No students yet" description="Saved students and search results will appear here." /> : renderStudentGrid(students)}
          </div>
        ) : display === 4 ? (
          <StudentData studata={sendDataToStudent} dis={killpage} openproject={openproject} isSiderVisible={isSiderVisible} toggleDashboard={toggleDashboard} />
        ) : display === 2 ? (
          <div className="space-y-4">
            <Filters sendDataToParent={FilterData} />
            <PageHeader
              eyebrow="Catalog"
              title="Explore projects"
              description={projects.length ? `${projects.length} project(s) on this page` : "Browse every project"}
              actions={<Button variant="outline" size="sm" onClick={() => goDisplay(0)} className="rounded-full"><ArrowLeft className="h-4 w-4" /> Go back</Button>}
            />
            {projects.length === 0 ? <NothingHere title="No projects" description="Try clearing the filters." /> : renderProjectGrid(projects)}
            <div className="flex items-center gap-2">
              {currentPage > 1 && <Button variant="outline" size="sm" onClick={handlePreviousPage} className="rounded-full"><ArrowLeft className="h-4 w-4" /> Prev</Button>}
              {currentPage < totalPages && <Button variant="outline" size="sm" onClick={handleNextPage} className="rounded-full">Next <ArrowRight className="h-4 w-4" /></Button>}
            </div>
          </div>
        ) : (
          <NothingHere />
        )}
      </AppShell>
    </div>
  );
}

export default HRMAIN;
