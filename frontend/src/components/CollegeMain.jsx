import React, { useState, useEffect, useCallback, useRef } from "react";
import axios from "axios";
import {
  LayoutDashboard,
  Upload,
  LogOut,
  GraduationCap,
  FolderKanban,
  CalendarDays,
  ArrowUpRight,
  Plus,
  Search,
  AlertTriangle,
  RotateCcw,
} from "lucide-react";
import { useParams, useNavigate } from "react-router-dom";
import { AppShell } from "./app-shell";
import Graph from "./Graph";
import FiltersCollege from "./FiltersCollege";
import DomainClick from "./DomainClick";
import Collegeprojectportfolio from "./collegeprojectportfolio";
import StudentDataclg from "./StudentDataclg";
import { Card } from "./ui/card";
import { Button } from "./ui/button";
import { Badge } from "./ui/badge";
import { Input } from "./ui/input";
import { Skeleton } from "./ui/skeleton";
import { BACKEND_URL } from "../lib/backend";
import { Spinner } from "./ui/spinner";

const CollegeMain = ({ checkSession }) => {
  const { projid } = useParams();
  const navigate = useNavigate();
  const expiredRef = useRef(false);

  useEffect(() => {
    const intervalId = setInterval(async () => {
      try {
        const response = await axios.get(
          `${BACKEND_URL}/checksessionexpiry`
        );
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

  const [display, setDisplay] = useState(0);
  const [suggestions, setSugesstions] = useState([]);
  const [sendDataToStudent, setSendDataToStudent] = useState(null);
  const [collegedetail, setCollegedetail] = useState([]);
  const [isProfileVisible, setIsProfileVisible] = useState(false);
  const [stack, setstack] = useState([[0, "Upload Date", false, 2024]]);
  const [selectedYear, setSelectedYear] = useState("2024");
  const [yearCount, setYearCount] = useState(null);
  const [searchterm, setSearchterm] = useState("");
  // In-flight search request: starting a new search aborts the previous one
  // so a slower earlier response can never overwrite the current query's
  // results (out-of-order resolution). `searching` drives the header spinner.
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
  // Cancels any in-flight search and retires its generation: a response that
  // already resolved (so abort() cannot stop it) still fails the
  // ref-identity check in runGuardedSearch and is ignored instead of
  // hijacking the view we are navigating to.
  const cancelSearch = () => {
    searchAbortRef.current?.abort();
    searchAbortRef.current = null;
    setSearching(false);
  };

  // Every view transition goes through here so a stale in-flight request can
  // never land after the view changed (cancelling is idempotent when nothing
  // is in flight).
  const goDisplay = (value) => {
    cancelSearch();
    setDisplay(value);
  };
  useEffect(() => () => {
    cancelSearch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Profile panel toggle: fetch only when opening (closing must not issue a
  // request) and serialize overlapping opens so a superseded response can
  // neither clear loading early nor leave a stale error behind cached data.
  const profileReqRef = useRef(0);
  const toggleDashboard1 = () => {
    const opening = !isProfileVisible;
    setIsProfileVisible(opening);
    if (opening) handlecollegedetail();
  };

  const handlesearch = async (inputData) => {
    try {
      if (inputData !== "") {
        const data = await runGuardedSearch((signal) =>
          axios.get(
            `${BACKEND_URL}/en/getsearchbycollege?term=${encodeURIComponent(inputData)}`,
            { signal }
          )
        );
        if (data === null) {
          return;
        }
        setSugesstions(data);
        goDisplay(1);
        setstack((prev) => [...prev, [1, inputData]]);
      }
    } catch (error) {
      console.error("Error fetching suggestions:", error);
    }
  };

  const deletesession = async () => {
    try {
      await axios.post(`${BACKEND_URL}/en/deletesession`);
      await checkSession();
    } catch (error) {
      console.error("Error deleting session:", error);
    }
  };

  const [receivedData, setReceivedData] = useState({ sort_by: "Upload Date", order: false });

  const handleclick = (data) => {
    goDisplay(2);
    setSendDataToStudent(data);
    setstack((prev) => [...prev, [2, data]]);
  };
  const handlestuclick = (data) => {
    goDisplay(3);
    setSendDataToStudent(data);
    setstack((prev) => [...prev, [3, data]]);
  };

  const updateReceivedData = (data) => {
    setReceivedData((prev) => ({ ...prev, ...data }));
    setstack((prev) => {
      const next = [...prev];
      next[0][1] = data.sort_by ?? next[0][1];
      next[0][2] = data.order ?? next[0][2];
      return next;
    });
  };

  const FilterData = useCallback((data) => updateReceivedData(data), []);

  // Full dashboard reset: search results carry no deeper history worth
  // preserving, so going "back" from a search always lands on a fresh
  // dashboard (issue #145) instead of stacking searches behind each other.
  // Detail views (2/3) keep stack-based back navigation below.
  const goDashboard = () => {
    if (projid) {
      navigate("/clgmain", { replace: true });
    }
    cancelSearch();
    setLinkError(false);
    setSearchterm("");
    setSugesstions([]);
    setSendDataToStudent(null);
    setstack([[0, receivedData.sort_by, receivedData.order, selectedYear]]);
    goDisplay(0);
  };

  const killpage = async () => {
    // Leaving detail drops the deep-link URL (replace, so Back cannot
    // resurrect the detail view) before restoring the previous view. The
    // stack pop happens regardless of outcome: a superseded/cancelled/failed
    // refetch must not orphan the detail entry (next Back would resurrect
    // it) nor leave the Back button dead.
    if (projid) {
      // The view below is restored explicitly, so the [projid] effect must
      // not reset it again on the way out.
      skipProjReset.current = true;
      navigate("/clgmain", { replace: true });
    }
    // Search results always go home: stacking searches would make "Back"
    // land on an older search instead of the dashboard (issue #145).
    if (display === 1) {
      goDashboard();
      return;
    }
    try {
      const len = stack.length;
      if (len < 2) {
        // Defensive: killpage is only reachable from a pushed detail view,
        // but a double-click on an empty stack must never index [-1].
        goDashboard();
        return;
      }
      if (stack[len - 2][0] === 0) {
        goDisplay(0);
        updateReceivedData({ sort_by: stack[len - 2][1], order: stack[len - 2][2] });
        setSelectedYear(stack[len - 2][3]);
      } else if (stack[len - 2][0] === 1) {
        const data = await runGuardedSearch((signal) =>
          axios.get(`${BACKEND_URL}/en/getsearchbycollege?term=${encodeURIComponent(stack[len - 2][1])}`, { signal })
        );
        if (data !== null) {
          setSugesstions(data);
          goDisplay(1);
        }
      } else if (stack[len - 2][0] === 2) {
        goDisplay(2);
        setSendDataToStudent(stack[len - 2][1]);
      } else if (stack[len - 2][0] === 3) {
        goDisplay(3);
        setSendDataToStudent(stack[len - 2][1]);
      }
    } catch (error) {
      console.error("Error going back:", error);
    } finally {
      // Pop regardless of outcome, but never below the root entry:
      // double-clicks share one stale length, so an unguarded pop on an
      // empty stack would crash the next Back.
      setstack((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev));
    }
  };

  // Tracks whether the profile fetch has settled: until then the header
  // account slot shows a neutral skeleton instead of logged-out CTAs.
  // Set only on success: a failed fetch (transient 500, missing doc) must
  // NOT fall back to signed-out CTAs for a session-guarded route — the
  // 10s session poller navigates away on true expiry; until then the
  // skeleton persists rather than lying about signed-out state.
  const [profileLoaded, setProfileLoaded] = useState(false);
  // Profile panel fetch state: without feedback a slow/failed fetch makes
  // "View profile" look dead (#183). profileLoaded keeps its existing
  // meaning (header slot only leaves skeleton on success).
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState(false);
  const handlecollegedetail = async () => {
    const reqId = ++profileReqRef.current;
    const isLatest = () => profileReqRef.current === reqId;
    setProfileLoading(true);
    setProfileError(false);
    try {
      const response = await axios.get(`${BACKEND_URL}/en/getcollegedetails`);
      if (!isLatest()) return; // superseded by a newer open; ignore
      setCollegedetail(response.data);
      setProfileLoaded(true);
    } catch (error) {
      console.error("error occurred:", error);
      if (!isLatest()) return;
      setProfileError(true);
    } finally {
      if (isLatest()) setProfileLoading(false);
    }
  };

  // Transient deep-link validation failure (network/5xx). Unlike an invalid
  // id, this is *unknown* — not "not found" — so the URL is kept for retry
  // and an error banner with retry is shown instead of silently landing on
  // the dashboard.
  const [linkError, setLinkError] = useState(false);
  const fetchData = async () => {
    try {
      if (projid) {
        setLinkError(false);
        const response = await axios.get(
          `${BACKEND_URL}/en/validateurl?projid=${projid}`
        );
        if (response.data === 1) { handleclick(projid); setLinkError(false); }
        else if (response.data === 2) { handlestuclick(projid); setLinkError(false); }
        else goDashboard();
      }
    } catch (error) {
      console.error("Error fetching data:", error);
      if (projid) {
        setLinkError(true);
      }
    }
  };

  const handleYearChange = (event) => {
    setSelectedYear(event.target.value);
    setstack((prev) => {
      const next = [...prev];
      next[0][3] = event.target.value;
      return next;
    });
  };

  // Distinguishes a killpage-driven URL cleanup (view already restored above)
  // from a raw URL change (browser back/forward, pasted link): only the
  // latter needs the stale detail view reset here.
  const skipProjReset = useRef(false);

  useEffect(() => {
    if (projid) {
      fetchData();
    } else {
      const skip = skipProjReset.current;
      skipProjReset.current = false;
      if (!skip && (display === 2 || display === 3)) {
        // Navigated off a deep link without killpage: clear the stale detail
        // view instead of showing it under a clean URL.
        goDashboard();
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projid]);

  useEffect(() => {
    handlecollegedetail();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let cancelled = false;
    const fetchCount = async () => {
      try {
        const response = await axios.get(
          `${BACKEND_URL}/en/getnoofprj?term=${encodeURIComponent(selectedYear)}`
        );
        if (!cancelled) setYearCount(response.data);
      } catch (error) {
        if (!cancelled) setYearCount(null);
      }
    };
    fetchCount();
    return () => {
      cancelled = true;
    };
  }, [selectedYear]);

  // Upload opens the form in a new tab (keeps dashboard context), with a
  // same-tab fallback: headless/strict popup blockers silently swallow
  // window.open (no navigation, no error — #183), in which case navigating
  // in place keeps the core college workflow reachable. Blockers vary in
  // how they fail — null return, throwing, or a stillborn Window that is
  // already closed — so all three shapes fall back.
  const openUpload = () => {
    let popup = null;
    try {
      popup = window.open(`/ProjectUploadForm`, "_blank", "noopener");
    } catch {
      popup = null;
    }
    if (!popup || popup.closed || typeof popup.closed === "undefined") {
      navigate("/ProjectUploadForm");
    }
  };

  const activeKey = "dashboard";
  const nav = [
    { key: "dashboard", label: "Dashboard", icon: <LayoutDashboard className="h-4 w-4" />, to: "/clgmain" },
    { key: "upload", label: "Upload", icon: <Upload className="h-4 w-4" />, to: "/ProjectUploadForm" },
  ];

  // Header nav: Dashboard resets fully to the overview (the Students item was
  // removed — no students-list view exists to target, and a decorative button
  // is the bug being fixed here). Upload opens the form in a new tab, like
  // the in-content Upload buttons. A deep-link URL (/clgmain/:projid) is
  // cleared first so refresh cannot reopen the detail view.
  const handleNavKey = (key) => {
    if (key === "upload") {
      openUpload();
      return;
    }
    goDashboard();
  };

  const collegeName = collegedetail?.college_name || "College dashboard";

  const submitSearch = () => {
    if (searchterm.trim() !== "") handlesearch(searchterm);
  };

  const headerSearch = (
    <div className="flex w-full min-w-0 items-center gap-2">
      <div className="relative min-w-0 flex-1">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          placeholder="Search projects, students, skills..."
          value={searchterm}
          onChange={(event) => setSearchterm(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") submitSearch();
          }}
          className="rounded-full bg-muted/60 pl-9"
        />
      </div>
      <Button variant="secondary" size="sm" onClick={submitSearch} aria-busy={searching} aria-label={searching ? "Searching…" : "Search"} title={searching ? "Searching…" : "Search"} className="shrink-0 rounded-full">
        {searching ? <Spinner className="h-4 w-4" /> : "Search"}
      </Button>
    </div>
  );

  const headerActions = (
    <Button size="sm" onClick={openUpload} aria-label="Add project" title="Add project" className="rounded-full shadow-lg shadow-indigo-600/25">
      <Plus className="h-4 w-4" aria-hidden="true" />
      <span className="sm:hidden">Add</span>
      <span className="hidden sm:inline">Add Project</span>
    </Button>
  );

  return (
    <div className="min-h-screen bg-muted/30">
      <AppShell
        user={collegedetail?.college_name ? { name: collegedetail.college_name, email: collegedetail.email_address } : null}
        onLogout={deletesession}
        nav={nav}
        active={activeKey}
        search={headerSearch}
        actions={headerActions}
        userLoading={!profileLoaded}
        onNavigate={handleNavKey}
        onProfile={toggleDashboard1}
        wide
      >
        {linkError && projid && (
          <div className="mb-4 flex flex-col gap-3 rounded-xl border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm sm:flex-row sm:items-center" role="alert">
            <p className="flex min-w-0 flex-1 items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-destructive" />
              <span className="truncate">Couldn&apos;t open this link. Check your connection and try again.</span>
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
        {isProfileVisible &&
          (collegedetail?.college_name || profileLoading || profileError) && (
          <div className="mb-4 flex flex-col gap-3 rounded-xl border bg-card px-4 py-3 text-card-foreground shadow-sm sm:flex-row sm:items-center sm:justify-between">
            {collegedetail?.college_name ? (
              <>
                <div className="flex items-center gap-3">
                  <span className="bg-brand-gradient grid h-10 w-10 place-items-center rounded-xl text-white shadow-lg shadow-indigo-600/25">
                    <GraduationCap className="h-5 w-5" />
                  </span>
                  <div>
                    <p className="font-display font-semibold">{collegedetail.college_name}</p>
                    <p className="text-sm text-muted-foreground">{collegedetail.email_address}</p>
                  </div>
                </div>
                <button
                  onClick={deletesession}
                  className="inline-flex items-center gap-1.5 self-start text-sm font-medium text-destructive hover:underline sm:self-auto"
                >
                  <LogOut className="h-4 w-4" /> Log out
                </button>
              </>
            ) : profileLoading ? (
              <div className="flex w-full items-center gap-3" role="status">
                <Skeleton className="h-10 w-10 shrink-0 rounded-xl" aria-hidden="true" />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <Skeleton className="h-4 w-40" aria-hidden="true" />
                  <Skeleton className="h-3.5 w-56" aria-hidden="true" />
                </div>
                <span className="sr-only">Loading profile…</span>
              </div>
            ) : profileError ? (
              <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-center">
                <p className="flex min-w-0 flex-1 items-center gap-2 text-sm">
                  <AlertTriangle className="h-4 w-4 shrink-0 text-destructive" />
                  <span className="truncate">Couldn&apos;t load the college profile. Check your connection.</span>
                </p>
                <Button size="sm" variant="outline" onClick={handlecollegedetail} className="shrink-0 rounded-full">
                  <RotateCcw className="h-4 w-4" />
                  Try again
                </Button>
              </div>
            ) : null}
          </div>
        )}
        {display === 0 && (
          <Card className="bg-brand-gradient mb-5 overflow-hidden border-0 text-white shadow-xl shadow-indigo-600/20">
            <div className="relative px-5 py-6 sm:px-8 sm:py-8">
              <div
                className="pointer-events-none absolute inset-0 opacity-30"
                style={{
                  backgroundImage:
                    "radial-gradient(420px 180px at 85% 10%, rgba(255,255,255,0.35), transparent), radial-gradient(360px 200px at 10% 100%, rgba(255,255,255,0.18), transparent)",
                }}
              />
              <div className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
                <div className="min-w-0">
                  <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.16em] text-white/70">
                    <GraduationCap className="h-3.5 w-3.5" /> College overview
                  </p>
                  <h1 className="font-display truncate text-2xl font-bold tracking-tight sm:text-3xl">
                    {collegeName}
                  </h1>
                  <p className="mt-1 max-w-xl text-sm text-white/80">
                    {collegedetail?.email_address || "Track uploads, domains and student work in one place."}
                  </p>
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <Badge className="border-white/25 bg-white/15 text-white hover:bg-white/20">
                      <FolderKanban className="mr-1 h-3 w-3" />
                      {yearCount ?? "—"} projects in {selectedYear}
                    </Badge>
                    <Badge className="border-white/25 bg-white/15 text-white hover:bg-white/20">
                      <CalendarDays className="mr-1 h-3 w-3" />
                      Sorted by {receivedData.sort_by}
                      {receivedData.order ? " · Asc" : " · Desc"}
                    </Badge>
                  </div>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  <Button
                    onClick={openUpload}
                    className="rounded-full bg-white text-indigo-700 shadow-lg hover:bg-white/90"
                  >
                    <Upload className="h-4 w-4" /> Upload project
                    <ArrowUpRight className="h-4 w-4" />
                  </Button>
                  <Button
                    variant="outline"
                    onClick={toggleDashboard1}
                    className="rounded-full border-white/30 bg-white/10 text-white hover:bg-white/20 hover:text-white"
                  >
                    View profile
                  </Button>
                </div>
              </div>
            </div>
          </Card>
        )}
        {display === 0 && <FiltersCollege sendDataToParent={FilterData} />}
        {display === 0 && (
          <Graph
            receivedData={receivedData}
            selectedYear={selectedYear}
            handleYearChange={handleYearChange}
            handleclick={handleclick}
          />
        )}
        {display === 1 && (
          <DomainClick handleclick={handleclick} handlebackClick={killpage} handlebackDashboard={goDashboard} suggestions={suggestions} />
        )}
        {display === 2 && (
          <Collegeprojectportfolio studata={sendDataToStudent} dis={killpage} handlestuclick={handlestuclick} />
        )}
        {display === 3 && (
          <StudentDataclg studata={sendDataToStudent} dis={killpage} handleclick={handleclick} />
        )}
      </AppShell>
    </div>
  );
};

export default CollegeMain;
